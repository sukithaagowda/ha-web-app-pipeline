# Highly Available Web App with CI/CD on AWS

A small Node.js web app deployed on AWS through a fully automated pipeline. A commit to the `main` branch is built and deployed with no manual steps. The app runs on an Auto Scaling group across multiple Availability Zones behind an HTTPS load balancer.

**Region:** Asia Pacific (Mumbai) `ap-south-1`
**Status:** All AWS resources were deleted after testing to avoid cost, so the live URL is no longer active.

## Architecture

```
GitHub (main)
   |  commit triggers
   v
CodePipeline:  Source (GitHub App)  ->  Build (CodeBuild)  ->  Deploy (CodeBuild: ASG instance refresh)
                                                                    |
                                                                    v
Route 53 (app.sukithacicd.online) -> ALB (HTTPS, ACM) -> Target group :8080 -> EC2 Auto Scaling group (multi-AZ)
```

## Components

| Part | Details |
|---|---|
| App | Node.js on port 8080. `/` shows the page, `/health` returns OK, `/load` runs a 20-second CPU loop for scaling tests |
| Pipeline | `ha-app-pipeline` (V2). Source: GitHub App, branch `main`, change detection on. Build: CodeBuild `ha-app-build` using `buildspec.yml`. Deploy: CodeBuild `ha-app-deploy` |
| Launch template | `ha-app-template`: Amazon Linux 2023, t3.micro, app security group, user data that installs Node.js and git, clones this repo and runs the app as a systemd service |
| Auto Scaling group | `ha-app-asg`: min 1, desired 1, max 2, three Availability Zones, attached to the target group |
| Load balancer | `ha-app-alb`, internet-facing. Target group `ha-app-tg` on HTTP 8080 with health check `/health` |
| DNS and TLS | Route 53 A alias record `app.sukithacicd.online` to the ALB. ACM certificate on the HTTPS:443 listener. HTTP:80 redirects to HTTPS |
| Scaling | Target tracking: `cpu-target-50` (average CPU 50 percent) and `request-count-100` (ALBRequestCountPerTarget 100) |

## Repository files

- `server.js`: the web app
- `package.json`: Node project file
- `buildspec.yml`: CodeBuild build instructions
- `appspec.yml` and `scripts/`: CodeDeploy files, not used (see the note below)

## Note on CodeDeploy

My AWS account is on the Free plan, where CodeDeploy is blocked. The console redirects to "Complete your account setup", and the CLI returns `SubscriptionRequiredException`. I chose not to upgrade the plan, because of the cost risk.

Instead, the Deploy stage is a CodeBuild action that runs:

```
aws autoscaling start-instance-refresh --auto-scaling-group-name ha-app-asg \
  --preferences '{"MinHealthyPercentage":100,"MaxHealthyPercentage":200,"InstanceWarmup":120}' \
  --region ap-south-1
```

New instances pull the latest code from this repo through the launch template user data, which gives the same automatic deployment as CodeDeploy would.

## How it was built

1. Created this repo with `server.js`, `package.json` and `buildspec.yml`.
2. Registered the domain `sukithacicd.online`, created a Route 53 hosted zone and pointed the registrar nameservers to it.
3. Requested an ACM certificate for `app.sukithacicd.online` and validated it with the DNS CNAME record.
4. Created security groups (ALB: 80 and 443 from anywhere; app: 8080 from the ALB only) and an IAM instance role.
5. Created the launch template. Version 2 user data:
   ```bash
   #!/bin/bash
   dnf update -y
   dnf install -y nodejs git
   git clone https://github.com/sukithaagowda/ha-web-app-pipeline.git /home/ec2-user/app
   # systemd unit runs: /usr/bin/node /home/ec2-user/app/server.js (Restart=always)
   systemctl enable --now ha-app
   ```
6. Created the target group and the ALB, with HTTP redirecting to HTTPS.
7. Created the Auto Scaling group and attached it to the target group.
8. Added the Route 53 alias record, then the two scaling policies.
9. Created the CodeBuild projects and the pipeline.
10. Tested everything (see Results), then deleted all resources.

## Results

- A commit to `main` (editing `server.js`) triggered the pipeline automatically, and the live site showed the new text.
- Target group targets were Healthy and `/health` returned OK.
- `http://` returned a 301 redirect and `https://` returned HTTP/2 200.
- Under load the group scaled out from 1 to 2 instances (AlarmHigh) and scaled back to 1 when the load stopped (AlarmLow).

## Challenges and fixes

| Problem | Cause | Fix |
|---|---|---|
| CodeDeploy unavailable | Free plan limitation | CodeBuild action plus Auto Scaling instance refresh (see note above) |
| No CodeBuild option in the pipeline wizard's Deploy list | The wizard lists only some deploy providers | Created the pipeline without Deploy, then edited it and added a Deploy stage with an AWS CodeBuild action |
| Deploy failed with AccessDenied | Pipeline role lacked `codebuild:StartBuild` | Added inline policy `allow-deploy-codebuild` and retried |
| CodeBuild could not start an instance refresh | CodeBuild role had no Auto Scaling permissions | Added inline policy `asg-instance-refresh` |
| CodeBuild form defaults wrong (Lambda, ARM, Python) | Console defaults | Changed to EC2, on-demand, Amazon Linux standard x86_64 |
| Deploy failed with `InstanceRefreshInProgress` | A second refresh was requested while one was running | Waited for the first to finish and retried |
| Target Unhealthy | Health check path was `/`, app serves `/health` | Changed the path to `/health` |
| HTTPS not working at first | ALB had only the HTTP listener | Added HTTPS:443 with the ACM certificate and an HTTP redirect |
| Instance without the app | Launched from launch template v1 | Made v2 the default, terminated the instance, the group replaced it |
| Target group delete blocked after ALB delete | ALB deletion still finishing | Waited a minute and deleted again |

## Cleanup

After testing I deleted the pipeline, CodeBuild projects, Auto Scaling group, ALB, target group, launch template, ACM certificate, Route 53 hosted zone, extra security groups, IAM roles, S3 artifact bucket and CloudWatch log groups.

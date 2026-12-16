#!/bin/bash
cd /home/ec2-user/app
nohup node server.js > /home/ec2-user/app/app.log 2>&1 < /dev/null &

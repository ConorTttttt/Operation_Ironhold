'use strict';
/* Keeps a match on the home network, so that no internet address is shown or sent. */
const net=require('node:net');
// The ranges that the internet never carries. 100.64.0.0/10 is also what private networks such as Tailscale use.
// Hamachi and Radmin VPN give out 25.x and 26.x, which belong to two defence ministries and not to homes.
const LOCAL=new net.BlockList();
for(const [ip,bits] of [['10.0.0.0',8],['172.16.0.0',12],['192.168.0.0',16],['100.64.0.0',10],['169.254.0.0',16],['127.0.0.0',8],['192.0.2.0',24],['25.0.0.0',8],['26.0.0.0',8]])LOCAL.addSubnet(ip,bits);
/** An IPv4 address that says nothing about who or where somebody is. */
const isLocal=ip=>net.isIPv4(ip)&&LOCAL.check(ip);
/** A log without the addresses in it, because people send logs to others for help. */
const withoutAddresses=text=>String(text)
  .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b(?::\d+)?/g,at=>at.startsWith('127.')?at:'(address)')
  .replace(/\[[0-9a-f]*:[0-9a-f:.]*(?:%\w+)?\](?::\d+)?/gi,'(address)');
module.exports={isLocal,withoutAddresses};

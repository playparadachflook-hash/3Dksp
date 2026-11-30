const fs = require('fs');
const ifaces = JSON.parse(fs.readFileSync('/tmp/fgt_ifaces.json', 'utf8')).results || {};
console.log('--- All Firewall Interface IPs ---');
for (const [k, v] of Object.entries(ifaces)) {
  if (v.ip && v.ip !== '0.0.0.0') {
    console.log(k.padEnd(16) + ' IP: ' + v.ip + ' / ' + v.mask);
  }
}

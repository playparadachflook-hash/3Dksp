const fs = require('fs');
const cmdb = JSON.parse(fs.readFileSync('/tmp/fgt_cmdb_ifaces.json', 'utf8')).results || [];
console.log('=== All Configured FortiGate Interfaces & VLANs (' + cmdb.length + ') ===');
cmdb.forEach(item => {
  if (item.ip && item.ip !== '0.0.0.0 0.0.0.0') {
    console.log(' - Name: ' + item.name.padEnd(16) + ' | Alias: ' + (item.alias || '-').padEnd(16) + ' | IP: ' + item.ip.padEnd(20) + ' | VLAN ID: ' + (item.vlanid || '-'));
  }
});

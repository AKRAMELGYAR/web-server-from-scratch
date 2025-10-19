const net = require('net');
const c = net.createConnection(3000, '127.0.0.1', () => {
  c.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n');
});

c.on('data', d => { process.stdout.write(d.toString()); });
c.on('end', () => { process.exit(0); });
setTimeout(() => process.exit(0), 2000);

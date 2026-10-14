// Preloaded only by the offline gate. Refuse external sockets before DNS/connect.
const net = require('node:net');
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = args[0];
  const options = Array.isArray(first) ? first[0] : first;
  const host = typeof options === 'object' && options !== null ? options.host : args[1];
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) {
    throw new Error('Offline gate forbids external network access');
  }
  return connect.apply(this, args);
};

import * as net from 'net';
import { newConn } from './src/HandelClient';

const server = net.createServer({ pauseOnConnect: true }, (socket: net.Socket) => {
    newConn(socket);
});

server.listen(3000, () => {
    console.log('Server running on port 3000');
});



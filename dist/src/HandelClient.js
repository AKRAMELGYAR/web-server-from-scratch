"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serveClient = serveClient;
exports.newConn = newConn;
const TcpConn_1 = require("./TcpConn");
const Dynamic_Buff_1 = require("./Dynamic-Buff");
const cutMessage_1 = require("./cutMessage");
const HTTP_1 = require("./HTTP");
// export async function handleClient(socket: net.Socket): Promise<void> {
//     console.log('New connection from', socket.remoteAddress, socket.remotePort);
//     const conn = new TCPConn(socket);
//     const buf: DynBuf = { data: Buffer.alloc(0), length: 0 };
//     conn.init();
//     try {
//         while (true) {
//             const msg = cutMessage(buf);
//             console.log(msg)
//             if (!msg) {
//                 const data: Buffer = await conn.read();
//                 bufPush(buf, data);
//                 if (data.length === 0) {
//                     console.log('Connection ended');
//                     break;
//                 }
//                 console.log('Received chunk:', data.toString());
//                 continue;
//             }
//             const msgStr = msg.toString();
//             const trimmed = msgStr.replace(/\r?\n$/, '');
//             if (trimmed === 'quit') {
//                 await conn.write(Buffer.from('Bye.\n'));
//                 socket.destroy();
//                 return;
//             } else {
//                 const reply = Buffer.concat([Buffer.from('Echo: '), msg]);
//                 await conn.write(reply);
//             }
//         }
//     } catch (err) {
//         console.error('Error:', err);
//     } finally {
//         socket.destroy();
//     }
// }
/////////////////////////////////////////////////////////
async function serveClient(conn) {
    const buf = { data: Buffer.alloc(0), length: 0 };
    while (true) {
        const msg = (0, cutMessage_1.cutMessage)(buf);
        if (!msg) {
            // need more data
            const data = await conn.read();
            (0, Dynamic_Buff_1.bufPush)(buf, data);
            // EOF?
            if (data.length === 0 && buf.length === 0) {
                return;
            }
            if (data.length === 0) {
                throw new HTTP_1.HTTPError(400, 'Unexpected EOF.');
            }
            continue;
        }
        const reqBody = (0, HTTP_1.readerFromReq)(conn, buf, msg);
        const res = await (0, HTTP_1.handleReq)(msg, reqBody);
        await (0, HTTP_1.writeHTTPResp)(conn, res);
        // close the connection for HTTP/1.0
        if (msg.version === '1.0') {
            return;
        }
        while ((await reqBody.read()).length > 0) { /* empty */ }
    }
}
async function newConn(socket) {
    const conn = new TcpConn_1.TCPConn(socket);
    conn.init();
    try {
        await serveClient(conn);
    }
    catch (exc) {
        console.error('exception:', exc);
        if (exc instanceof HTTP_1.HTTPError) {
            const resp = {
                code: exc.code,
                headers: [],
                body: (0, HTTP_1.readerFromMemory)(Buffer.from(exc.message + '\n')),
            };
            try {
                await (0, HTTP_1.writeHTTPResp)(conn, resp);
            }
            catch (exc) { /* ignore */ }
        }
    }
    finally {
        socket.destroy();
    }
}

import * as net from 'net';
import { TCPConn } from './TcpConn';
import { DynBuf, bufPush } from './Dynamic-Buff';
import { cutMessage } from './cutMessage';
import { HTTPReq, HTTPRes, BodyReader, readerFromMemory, writeHTTPResp, handleReq, readerFromReq, HTTPError } from './HTTP';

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

export async function serveClient(conn: TCPConn): Promise<void> {
    const buf: DynBuf = { data: Buffer.alloc(0), length: 0 };
    while (true) {
        const msg: null | HTTPReq = cutMessage(buf);
        if (!msg) {
            // need more data
            const data = await conn.read();
            bufPush(buf, data);
            // EOF?
            if (data.length === 0 && buf.length === 0) {
                return;
            }
            if (data.length === 0) {
                throw new HTTPError(400, 'Unexpected EOF.');
            }

            continue;
        }

        const reqBody: BodyReader = readerFromReq(conn, buf, msg);
        const res: HTTPRes = await handleReq(msg, reqBody);
        await writeHTTPResp(conn, res);
        // close the connection for HTTP/1.0
        if (msg.version === '1.0') {
            return;
        }
        while ((await reqBody.read()).length > 0) { /* empty */ }
    }
}

export async function newConn(socket: net.Socket): Promise<void> {
    const conn: TCPConn = new TCPConn(socket);
    conn.init();
    try {
        await serveClient(conn);
    } catch (exc) {
        console.error('exception:', exc);
        if (exc instanceof HTTPError) {
            const resp: HTTPRes = {
                code: exc.code,
                headers: [],
                body: readerFromMemory(Buffer.from(exc.message + '\n')),
            };
            try {
                await writeHTTPResp(conn, resp);
            } catch (exc) { /* ignore */ }
        }
    } finally {
        socket.destroy();
    }
}
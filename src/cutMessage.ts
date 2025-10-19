import { DynBuf, bufPop } from './Dynamic-Buff';
import { HTTPReq, parseHTTPReq, HTTPError } from './HTTP';
// export function cutMessage(buf: DynBuf): null | Buffer {
//     const data = buf.data.subarray(0, buf.length);

//     for (let i = 0; i + 1 < data.length; i++) {
//         if (data[i] === 0x0d && data[i + 1] === 0x0a) {
//             const msg = Buffer.from(data.subarray(0, i + 2));
//             bufPop(buf, i + 2);
//             return msg;
//         }
//     }

//     const idx = data.indexOf(0x0a);
//     if (idx < 0) return null;

//     const msg = Buffer.from(data.subarray(0, idx + 1));
//     bufPop(buf, idx + 1);
//     return msg;
// }

const kMaxHeaderLen = 1024 * 8;

export function cutMessage(buf: DynBuf): null | HTTPReq {
    const idx = buf.data.subarray(0, buf.length).indexOf('\r\n\r\n');
    if (idx < 0) {
        if (buf.length >= kMaxHeaderLen) {
            throw new HTTPError(413, 'header is too large');
        }
        return null;
    }
    const msg = parseHTTPReq(buf.data.subarray(0, idx + 4));
    bufPop(buf, idx + 4);
    return msg;
}
import { bufPop, bufPush, DynBuf } from "./Dynamic-Buff";
import { TCPConn } from "./TcpConn";

export class HTTPError extends Error {
    code: number;
    constructor(code: number, message: string) {
        super(message);
        this.code = code;
        Object.setPrototypeOf(this, HTTPError.prototype);
    }
}

export type HTTPReq = {
    method: string,
    uri: Buffer,
    version: string,
    headers: Buffer[],
};


export type HTTPRes = {
    code: number,
    headers: Buffer[],
    body: BodyReader,
};

export type BodyReader = {
    length: number,
    read: () => Promise<Buffer>,
}

export function fieldGet(headers: Buffer[], key: string): null | Buffer {
    const lower = key.toLowerCase();
    for (const h of headers) {
        const s = h.toString('latin1');
        const idx = s.indexOf(':');
        if (idx <= 0) continue;
        const name = s.substring(0, idx).trim().toLowerCase();
        if (name === lower) {
            const val = s.substring(idx + 1).replace(/^\s+/, '');
            return Buffer.from(val, 'latin1');
        }
    }
    return null;
}

export function splitLines(data: Buffer): Buffer[] {
    const lines: Buffer[] = [];
    let start = 0;
    for (let i = 0; i + 1 < data.length; i++) {
        if (data[i] === 0x0d && data[i + 1] === 0x0a) {
            lines.push(Buffer.from(data.subarray(start, i)));
            start = i + 2;
            i++;
        }
    }
    lines.push(Buffer.from(data.subarray(start, data.length)));
    return lines;
}

export function parseRequestLine(line: Buffer): [string, Buffer, string] {
    const s = line.toString('latin1');
    const parts = s.split(' ');
    const method = parts[0] || '';
    let uriStr = parts[1] || '/';

    if (/^https?:\/\//i.test(uriStr)) {
        const afterScheme = uriStr.indexOf('//') + 2;
        const slashIdx = uriStr.indexOf('/', afterScheme);
        uriStr = slashIdx === -1 ? '/' : uriStr.substring(slashIdx);
    }
    const uri = Buffer.from(uriStr, 'latin1');
    const version = (parts[2] || '').replace(/^HTTP\//, '');
    return [method, uri, version];
}

export function validateHeader(h: Buffer): boolean {
    if (h.length === 0) return true;
    const s = h.toString('latin1');
    const idx = s.indexOf(':');
    if (idx <= 0) {
        console.error('Invalid header (no colon):', JSON.stringify(s));
        return false;
    }
    const name = s.substring(0, idx).trim();
    if (!/^[A-Za-z0-9-!#$%&'*+.^_`|~]+$/.test(name)) {
        console.error('Invalid header name:', JSON.stringify(name));
        return false;
    }
    return true;
}

export function parseDec(s: string): number {
    const n = parseInt(s.trim(), 10);
    return isNaN(n) ? NaN : n;
}

export function encodeHTTPResp(resp: HTTPRes): Buffer {
    const reason = '';
    let headerLines = `HTTP/1.1 ${resp.code} ${reason}\r\n`;
    for (const h of resp.headers) {
        headerLines += h.toString('latin1') + '\r\n';
    }
    headerLines += '\r\n';
    const headerBuf = Buffer.from(headerLines, 'latin1');
    return headerBuf;
}

export function parseHTTPReq(data: Buffer): HTTPReq {
    const lines: Buffer[] = splitLines(data);
    const [method, uri, version] = parseRequestLine(lines[0]);
    const headers: Buffer[] = [];
    for (let i = 1; i < lines.length - 1; i++) {
        const h = Buffer.from(lines[i]);    // copy
        if (!validateHeader(h)) {
            throw new HTTPError(400, 'bad field');
        }
        headers.push(h);
    }
    console.assert(lines[lines.length - 1].length === 0);
    return {
        method: method, uri: uri, version: version, headers: headers,
    };
}

export function readerFromReq(
    conn: TCPConn, buf: DynBuf, req: HTTPReq): BodyReader {
    let bodyLen = -1;
    const contentLen = fieldGet(req.headers, 'Content-Length');
    if (contentLen) {
        bodyLen = parseDec(contentLen.toString('latin1'));
        if (isNaN(bodyLen)) {
            throw new HTTPError(400, 'bad Content-Length.');
        }
    }
    const bodyAllowed = !(req.method === 'GET' || req.method === 'HEAD');
    const chunked = fieldGet(req.headers, 'Transfer-Encoding')
        ?.equals(Buffer.from('chunked')) || false;
    if (!bodyAllowed && (bodyLen > 0 || chunked)) {
        throw new HTTPError(400, 'HTTP body not allowed.');
    }
    if (!bodyAllowed) {
        bodyLen = 0;
    }

    if (bodyLen >= 0) {
        return readerFromConnLength(conn, buf, bodyLen);
    } else if (chunked) {
        throw new HTTPError(501, 'TODO');
    } else {
        throw new HTTPError(501, 'TODO');
    }
}


export function readerFromConnLength(
    conn: TCPConn, buf: DynBuf, remain: number): BodyReader {
    return {
        length: remain,
        read: async (): Promise<Buffer> => {
            if (remain === 0) {
                return Buffer.from('');
            }
            if (buf.length === 0) {
                const data = await conn.read();
                bufPush(buf, data);
                if (data.length === 0) {
                    // expect more data!
                    throw new Error('Unexpected EOF from HTTP body');
                }
            }
            const consume = Math.min(buf.length, remain);
            remain -= consume;
            const data = Buffer.from(buf.data.subarray(0, consume));
            bufPop(buf, consume);
            return data;
        }
    };
}

export async function handleReq(req: HTTPReq, body: BodyReader): Promise<HTTPRes> {
    let resp: BodyReader;
    switch (req.uri.toString('latin1')) {
        case '/echo':
            resp = body;
            break;
        default:
            resp = readerFromMemory(Buffer.from('hello world.\n'));
            break;
    }

    return {
        code: 200,
        headers: [Buffer.from('Server: my_first_http_server')],
        body: resp,
    };
}

export function readerFromMemory(data: Buffer): BodyReader {
    let done = false;
    return {
        length: data.length,
        read: async (): Promise<Buffer> => {
            if (done) {
                return Buffer.from(''); // no more data
            } else {
                done = true;
                return data;
            }
        },
    };
}

export async function writeHTTPResp(conn: TCPConn, resp: HTTPRes): Promise<void> {
    if (resp.body.length < 0) {
        throw new Error('TODO: chunked encoding');
    }
    console.assert(!fieldGet(resp.headers, 'Content-Length'));
    resp.headers.push(Buffer.from(`Content-Length: ${resp.body.length}`));
    // write the header
    await conn.write(encodeHTTPResp(resp));
    // write the body
    while (true) {
        const data = await resp.body.read();
        if (data.length === 0) {
            break;
        }
        await conn.write(data);
    }
}
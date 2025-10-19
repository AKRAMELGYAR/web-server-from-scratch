import * as net from 'net';

export class TCPConn {
    private socket: net.Socket;
    private err: Error | null;
    private ended: boolean;
    private reader: {
        resolve: (value: Buffer) => void,
        reject: (err: Error) => void
    } | null;

    constructor(socket: net.Socket) {
        this.socket = socket;
        this.err = null;
        this.ended = false;
        this.reader = null;

    }

    init(): void {
        this.socket.on('data', (data: Buffer) => {
            if (this.reader) {
                this.socket.pause()
                this.reader.resolve(data);
                this.reader = null;
            }
        });

        this.socket.on('end', () => {
            this.ended = true;
            if (this.reader) {
                this.reader.resolve(Buffer.from(''));
                this.reader = null;
            }
        });
        this.socket.on('error', (err: Error) => {
            this.err = err;
            if (this.reader) {
                this.reader.reject(err);
                this.reader = null;
            }
        });
    }

    async read(): Promise<Buffer> {
        if (this.reader) throw new Error('Cannot read concurrently');
        if (this.err) throw this.err;
        if (this.ended) return Buffer.from('');

        return new Promise<Buffer>((resolve, reject) => {
            this.reader = { resolve, reject };
            this.socket.resume();
        });
    }


    async write(data: Buffer): Promise<void> {
        if (this.err) throw this.err;
        if (data.length === 0) return;

        return new Promise((resolve, reject) => {
            this.socket.write(data, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    }
}
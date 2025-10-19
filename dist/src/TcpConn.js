"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TCPConn = void 0;
class TCPConn {
    constructor(socket) {
        this.socket = socket;
        this.err = null;
        this.ended = false;
        this.reader = null;
    }
    init() {
        this.socket.on('data', (data) => {
            if (this.reader) {
                this.socket.pause();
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
        this.socket.on('error', (err) => {
            this.err = err;
            if (this.reader) {
                this.reader.reject(err);
                this.reader = null;
            }
        });
    }
    async read() {
        if (this.reader)
            throw new Error('Cannot read concurrently');
        if (this.err)
            throw this.err;
        if (this.ended)
            return Buffer.from('');
        return new Promise((resolve, reject) => {
            this.reader = { resolve, reject };
            this.socket.resume();
        });
    }
    async write(data) {
        if (this.err)
            throw this.err;
        if (data.length === 0)
            return;
        return new Promise((resolve, reject) => {
            this.socket.write(data, (err) => {
                if (err)
                    reject(err);
                else
                    resolve();
            });
        });
    }
}
exports.TCPConn = TCPConn;

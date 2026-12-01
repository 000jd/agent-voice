export function wavBuffer(seconds = 4, rate = 16000): Buffer {
	const samples = Math.floor(seconds * rate);
	const buffer = Buffer.alloc(44 + samples * 2);
	buffer.write('RIFF', 0);
	buffer.writeUInt32LE(36 + samples * 2, 4);
	buffer.write('WAVE', 8);
	buffer.write('fmt ', 12);
	buffer.writeUInt32LE(16, 16);
	buffer.writeUInt16LE(1, 20);
	buffer.writeUInt16LE(1, 22);
	buffer.writeUInt32LE(rate, 24);
	buffer.writeUInt32LE(rate * 2, 28);
	buffer.writeUInt16LE(2, 32);
	buffer.writeUInt16LE(16, 34);
	buffer.write('data', 36);
	buffer.writeUInt32LE(samples * 2, 40);
	for (let index = 0; index < samples; index += 1) {
		buffer.writeInt16LE(
			Math.round(Math.sin((index / rate) * Math.PI * 2 * 440) * 5000),
			44 + index * 2
		);
	}
	return buffer;
}

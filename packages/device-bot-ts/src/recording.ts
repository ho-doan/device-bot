import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

import { DeviceBotError, type HttpSession } from './transport.js';

const readTool = 'mobile_read_screen_recording_chunk';
const maxChunkBytes = 64 * 1024;
const maxRecordingBytes = 1024 * 1024 * 1024;

interface RecordingChunk {
  offset: number;
  size: number;
  data: string;
}

export async function saveScreenRecording(session: HttpSession, recordingId: string, path: string): Promise<void> {
  if (!recordingId.trim()) throw new TypeError('A recording ID is required');
  if (!path.trim()) throw new TypeError('A recording output path is required');
  const destination = resolve(path);
  const directory = dirname(destination);
  await mkdir(directory, { recursive: true });
  const temporary = await mkdtemp(join(directory, '.device-bot-recording-'));
  const partial = join(temporary, 'video.mp4');
  try {
    await writeFile(partial, recordingChunks(session, recordingId), { mode: 0o600 });
    await rename(partial, destination);
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function* recordingChunks(session: HttpSession, recordingId: string): AsyncGenerator<Buffer> {
  let offset = 0;
  let size: number | undefined;
  while (size === undefined || offset < size) {
    const { structuredContent: chunk } = await session.tool<RecordingChunk>(readTool, { recordingId, offset });
    if (!chunk || chunk.offset !== offset || !Number.isSafeInteger(chunk.size) ||
        chunk.size <= offset || chunk.size > maxRecordingBytes || (size !== undefined && chunk.size !== size)) {
      throw new DeviceBotError(`${readTool}: invalid recording offset or size`);
    }
    if (typeof chunk.data !== 'string' || chunk.data.length > 4 * Math.ceil(maxChunkBytes / 3)) {
      throw new DeviceBotError(`${readTool}: invalid recording data`);
    }
    const bytes = Buffer.from(chunk.data, 'base64');
    if (!bytes.length || bytes.length > maxChunkBytes || bytes.length > chunk.size - offset ||
        bytes.toString('base64') !== chunk.data) {
      throw new DeviceBotError(`${readTool}: invalid recording data`);
    }
    size = chunk.size;
    offset += bytes.length;
    yield bytes;
  }
}

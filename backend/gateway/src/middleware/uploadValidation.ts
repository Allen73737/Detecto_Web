import { mkdirSync } from 'node:fs';
import { open, readFile, rm } from 'node:fs/promises';
import type { RequestHandler } from 'express';
import multer from 'multer';
import type { Env } from '../config/env.js';
import { detectType } from '../lib/fileType.js';
import { newId } from '../lib/util.js';
import { inspectZip } from '../lib/zipInspect.js';
import { AppError } from './errorHandler.js';

export interface ValidatedFile {
  name: string; // sanitised display name only; never used as a path
  path: string;
  size: number;
  type: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    validatedFiles?: ValidatedFile[];
  }
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const clean = base
    .normalize('NFKC')
    .replace(/[^\w.\- ()]/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 120);
  return clean || 'file';
}

export function uploadMiddleware(env: Env): RequestHandler[] {
  mkdirSync(env.UPLOAD_DIR, { recursive: true });
  const maxFile = Math.floor(env.MAX_FILE_MB * 1024 * 1024);
  const upload = multer({
    storage: multer.diskStorage({
      destination: env.UPLOAD_DIR,
      filename: (_req, _file, cb) => cb(null, `${newId()}.upload`), // random, extension-less
    }),
    limits: {
      fileSize: maxFile,
      files: env.MAX_FILES,
      fields: 5,
      fieldSize: env.MAX_TEXT_CHARS * 4,
    },
  });

  const parse: RequestHandler = (req, res, next) => {
    if (!req.is('multipart/form-data')) return next();
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > env.MAX_REQUEST_MB * 1024 * 1024)
      return next(
        new AppError(413, 'PAYLOAD_TOO_LARGE', `Request exceeds ${env.MAX_REQUEST_MB} MB.`),
      );
    upload.array('files', env.MAX_FILES)(req, res, (err: unknown) => {
      if (!err) return next();
      const files = (req.files as Express.Multer.File[] | undefined) ?? [];
      void Promise.all(files.map((f) => rm(f.path, { force: true })));
      if (err instanceof multer.MulterError) {
        const msg =
          err.code === 'LIMIT_FILE_SIZE'
            ? `Each file must be at most ${env.MAX_FILE_MB} MB.`
            : err.code === 'LIMIT_FILE_COUNT'
              ? `At most ${env.MAX_FILES} files per request.`
              : 'Upload rejected.';
        return next(new AppError(413, 'UPLOAD_REJECTED', msg));
      }
      next(err);
    });
  };

  const validate: RequestHandler = async (req, _res, next) => {
    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    const accepted: ValidatedFile[] = [];
    try {
      for (const f of files) {
        const fh = await open(f.path, 'r');
        const head = Buffer.alloc(4096);
        const { bytesRead } = await fh.read(head, 0, 4096, 0);
        await fh.close();
        const type = detectType(head.subarray(0, bytesRead));
        const name = sanitizeFilename(f.originalname);
        if (!type)
          throw new AppError(
            415,
            'UNSUPPORTED_FILE_TYPE',
            `'${name}' is not a supported file type. Supported: images (PNG, JPEG, GIF, WebP, BMP, TIFF), PDF, DOCX, ZIP, EML and text files.`,
          );
        if (type === 'zip') {
          const check = inspectZip(await readFile(f.path), {
            maxEntries: 500,
            maxTotalBytes: 50 * 1024 * 1024,
            maxRatio: 100,
          });
          if (!check.ok) throw new AppError(415, 'ARCHIVE_REJECTED', `'${name}': ${check.reason}.`);
        }
        accepted.push({ name, path: f.path, size: f.size, type });
      }
      req.validatedFiles = accepted;
      next();
    } catch (e) {
      await Promise.all(files.map((f) => rm(f.path, { force: true })));
      next(e);
    }
  };

  return [parse, validate];
}

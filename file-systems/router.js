// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import express from 'express';
import fs from 'fs';
import { Buffer } from 'buffer';

class ClientError extends Error {}

function invalidPathname() {
  throw new Error('Invalid pathname.');
}

function getPathnameSegments(req) {
  const pathname = req.query.pathname;
  if (typeof pathname !== 'string') {
    invalidPathname();
  }
  const pathnameSegments = pathname.split('/');
  if (pathnameSegments.length === 1) {
    invalidPathname();
  }
  if (pathnameSegments[0] !== '') {
    invalidPathname();
  }
  for (let i = 1; i < pathnameSegments.length; i++) {
    if (pathnameSegments[i] === '..') {
      invalidPathname();
    }
  }
  return pathnameSegments.slice(1);
}

function invalidContents() {
  throw new Error('Invalid contents.');
}

function getContents(req) {
  const contents = req.body;
  if (!Buffer.isBuffer(contents)) {
    invalidContents();
  }
  return contents;
}

function makeRouter(fileSystem, options) {
  let root = null;
  try {
    root = fs.realpathSync.native(options.root);
  } catch (exception) {
    if (exception.code = 'ENOENT') {
      throw new Error('The root does not exist.');
    } else {
      throw exception;
    }
  }
  const stat = fs.statSync(root);
  if (!stat.isDirectory()) {
    throw new Error('The root is not a directory.');
  }
  options.root = root;
  options.ClientError = ClientError;
  const router = express.Router();
  router.get('/get-capabilities', (req, res) => {
    res.json(fileSystem.getCapabilities(options));
  });
  router.get('/get-file-contents', (req, res) => {
    const pathnameSegments = getPathnameSegments(req);
    res.send(fileSystem.getFileContents(pathnameSegments, options));
  });
  router.put('/put-file-contents', express.raw({limit: '1mb'}), (req, res) => {
    const pathnameSegments = getPathnameSegments(req);
    const contents = getContents(req);
    fileSystem.putFileContents(pathnameSegments, contents, options);
    res.end();
  });
  router.use((err, req, res, next) => {
    console.log(err.message);
    if (err instanceof ClientError) {
      res.status(400).send(err.message);
    } else {
      res.status(500).send('Internal Server Error');
    }
  });
  return router;
}

export default makeRouter;

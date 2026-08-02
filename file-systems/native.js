// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import path from 'path';
import fs from 'fs';

function checkIsWritable(options) {
  if (!options.writable) {
    throw new Error('The file system is not writable.');
  }
}

function toNativePathname(pathnameSegments, options) {
  return path.join(options.root, ...pathnameSegments);
}

function checkIsRegularFile(nativePathname) {
  const stat = fs.statSync(nativePathname, {throwIfNoEntry: false});
  if (stat === undefined) {
    throw new Error('The file does not exist.');
  }
  if (!stat.isFile()) {
    throw new Error('The file is not a regular file.');
  }
}

export function getCapabilities(options) {
  return {writable: options.writable};
}

export function getFileContents(pathnameSegments, options) {
  const nativePathname = toNativePathname(pathnameSegments, options);
  checkIsRegularFile(nativePathname);
  return fs.readFileSync(nativePathname);
}

export function putFileContents(pathnameSegments, contents, options) {
  checkIsWritable(options);
  const nativePathname = toNativePathname(pathnameSegments, options);
  checkIsRegularFile(nativePathname);
  fs.writeFileSync(nativePathname, contents);
}

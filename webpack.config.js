// SPDX-FileCopyrightText: Copyright (c) 2024-2026 Raphaël Van Dyck
// SPDX-License-Identifier: BSD-3-Clause

import HTMLWebpackPlugin from 'html-webpack-plugin';
import ESLintWebpackPlugin from 'eslint-webpack-plugin';
import CopyWebpackPlugin from 'copy-webpack-plugin';
import AdmZip from 'adm-zip';
import LicenseChecker from 'license-checker';
import url from 'url';
import path from 'path';
import fs from 'fs';

const __filename = url.fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class ArchiveSystemFilesWebpackPlugin {
  apply(compiler) {
    compiler.hooks.done.tap(
      'Archive System Files Webpack Plugin',
      stats => {
        if (['production'].includes(stats.compilation.options.mode)) {
          const zip = new AdmZip();
          for (const file of fs.readdirSync(path.join(__dirname, 'system-files'))) {
            zip.addFile(file, fs.readFileSync(path.join(__dirname, 'system-files', file)));
          }
          zip.writeZip(path.join(__dirname, 'ide', 'system-files.zip'));
        }
      }
    );
  }
}

class PublishSystemFilesWebpackPlugin {
  apply(compiler) {
    compiler.hooks.done.tap(
      'Publish System Files Webpack Plugin',
      stats => {
        if (['production'].includes(stats.compilation.options.mode)) {
          writeTOC();
        }
      }
    );
  }
}

function copySystemFile(filename) {
  fs.copyFileSync(
    path.join(__dirname, 'system-files', filename),
    path.join(__dirname, 'ide', 'contents', filename)
  );
}

function writePreamble(stream, iframe) {
  stream.write('<?php require $_SERVER[\'DOCUMENT_ROOT\'] . \'/common/common.php\'; start_session(); ?>');
  stream.write('<!doctype html>');
  stream.write('<html>');
  stream.write('<?php include $_SERVER[\'DOCUMENT_ROOT\'] . \'/common/head.php\'; ?>');
  stream.write('<body>');
  stream.write('<?php include $_SERVER[\'DOCUMENT_ROOT\'] . \'/common/limbo.php\'; ?>');
  stream.write('<div id="wrapper">');
  stream.write('<?php include $_SERVER[\'DOCUMENT_ROOT\'] . \'/common/header.php\'; ?>');
  stream.write('<?php include $_SERVER[\'DOCUMENT_ROOT\'] . \'/common/navigation-bar.php\'; ?>');
  if (iframe) {
    stream.write('<section id="main_content" class="iframe">');
  } else {
    stream.write('<section id="main_content">');
  }
}

function writePostamble(stream) {
  stream.write('</section>');
  stream.write('<?php include $_SERVER[\'DOCUMENT_ROOT\'] . \'/common/footer.php\'; ?>');
  stream.write('</div>');
  stream.write('</body>');
  stream.write('</html>');
}

function writeTOC() {
  fs.mkdirSync(path.join(__dirname, 'ide', 'contents'));
  copySystemFile('common.css');
  copySystemFile('common.js');
  const stream = fs.createWriteStream(path.join(__dirname, 'ide', 'contents', 'toc.php'));
  writePreamble(stream);
  stream.write('<ul>');
  addTOCEntry(stream, 'USER-MANUAL');
  addTOCEntry(stream, 'TUTORIAL');
  addTOCEntry(stream, 'REFERENCE-MANUAL');
  addTOCEntry(stream, 'IMPLEMENTATION-NOTES');
  addTOCEntry(stream, 'BIBLIOGRAPHY');
  addTOCEntry(stream, 'LICENSE');
  stream.write('</ul>');
  writePostamble(stream);
  stream.end();
}

function addTOCEntry(tocStream, filename) {
  let htmlContents = fs.readFileSync(path.join(__dirname, 'system-files', filename), {encoding: 'utf8'});
  htmlContents = htmlContents.replace(/<html>|<head>|___cssURL___|___jsURL___/g, string => {
    switch (string) {
      case '<html>':
        return `<html class="light">`;
      case '<head>':
        return `<head><link rel="canonical" href="https://evlambda.org/ide/contents/${filename + '.php'}"/>`;
      case '___cssURL___':
        return 'common.css';
      case  '___jsURL___':
        return 'common.js';
    }
  });
  fs.writeFileSync(path.join(__dirname, 'ide', 'contents', filename + '.html'), htmlContents);
  const stream = fs.createWriteStream(path.join(__dirname, 'ide', 'contents', filename + '.php'));
  writePreamble(stream, true);
  stream.write(`<iframe src="${filename + '.html'}"></iframe>`);
  writePostamble(stream);
  stream.end();
  tocStream.write(`<li><a href="${filename + '.php'}">${filename}</a></li>`);
}

class GenerateBOMWebpackPlugin {
  apply(compiler) {
    compiler.hooks.done.tap(
      'Generate BOM Webpack Plugin',
      stats => {
        if (['production'].includes(stats.compilation.options.mode)) {
          LicenseChecker.init(
            {start: '.'},
            (error, packages) => {
              if (error) {
                console.log('LicenseChecker error');
              } else {
                const pkgs = new Map();
                for (const [key, value] of Object.entries(packages)) {
                  // xxx@major.minor.patch => xxx
                  // @xxx/yyy@major.minor.patch => @xxx/yyy
                  pkgs.set(key.substring(0, key.lastIndexOf('@')), value);
                }
                const modules = new Set();
                modules.add('mathjax');
                modules.add('@mathjax/mathjax-newcm-font');
                modules.add('@mathjax/mathjax-stix2-font');
                for (const [pathname, module] of stats.compilation._modules.entries()) {
                  const match = pathname.match(/\/node_modules\/([^@][^\/]*)\//);
                  // .../node_modules/xxx/... => xxx
                  if (match) {
                    modules.add(match[1]);
                  } else {
                    const match = pathname.match(/\/node_modules\/(@[^\/]+\/[^\/]+)\//);
                    // .../node_modules/@xxx/yyy/... => @xxx/yyy
                    if (match) {
                      modules.add(match[1]);
                    }
                  }
                }
                const stream = fs.createWriteStream(path.join(__dirname, 'ide', 'bom.html'));
                stream.write('<!doctype html>');
                stream.write('<html>');
                stream.write('<head>');
                stream.write('<meta charset="utf-8">');
                stream.write('<title>E/V Lambda</title>');
                stream.write('<meta name="author" content="Raphaël Van Dyck">');
                stream.write('<link rel="icon" type="image/png" href="/images/favicon.png">');
                stream.write('<style>p.module {font-size: large; font-weight: bold;} p.property {margin: 0.5em 0;}</style>');
                stream.write('</head>');
                stream.write('<body>');
                stream.write('<p>Here is a list of the libraries used by the IDE.</p>');
                for (const module of Array.from(modules).sort()) {
                  const pkg = pkgs.get(module);
                  stream.write(`<p class="module">${htmlEscape(module)}</p>`);
                  writePackageProperty(stream, pkg, 'name');
                  writePackageProperty(stream, pkg, 'version');
                  writePackageProperty(stream, pkg, 'description');
                  writePackageProperty(stream, pkg, 'repository');
                  writePackageProperty(stream, pkg, 'publisher');
                  writePackageProperty(stream, pkg, 'email');
                  writePackageProperty(stream, pkg, 'url');
                  writePackageProperty(stream, pkg, 'licenses');
                  writeLicenseFile(stream, pkg);
                }
                stream.write('</body>');
                stream.write('</html>');
                stream.end();
              }
            }
          );
        }
      }
    );
  }
}

function writePackageProperty(stream, pkg, propertyName) {
  const propertyValue = pkg[propertyName];
  if (propertyValue) {
    const escapedPropertyValue = htmlEscape(propertyValue);
    if (/^https?:\/\//.test(propertyValue)) {
      stream.write(`<p class="property">${propertyName}: <a href="${escapedPropertyValue}">${escapedPropertyValue}</a></p>`);
    } else {
      stream.write(`<p class="property">${propertyName}: ${escapedPropertyValue}</p>`);
    }
  }
}

function writeLicenseFile(stream, pkg) {
  const licenseFile = pkg.licenseFile;
  if (licenseFile) {
    const basename = path.basename(licenseFile, path.extname(licenseFile)).toUpperCase();
    if (basename !== 'README' && fs.existsSync(licenseFile)) {
      stream.write('<pre>');
      stream.write(htmlEscape(fs.readFileSync(licenseFile, {encoding: 'utf8'})));
      stream.write('</pre>');
    }
  }
}

function htmlEscape(string) {
  return string.replace(/[<>&'"]/g, char => {
    switch (char) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '\'':
        return '&apos;';
      case '"':
        return '&quot;';
    }
  });
}

export default env => {
  const mode = env.production ? 'production' : 'development';
  console.log(`mode = ${mode}`);
  return {
    entry: './src/ide.jsx',
    output: {
      path: path.join(__dirname, 'ide'),
      filename: 'ide.js',
      clean: true
    },
    module: {
      rules: [
        {
          test: /\.(js|jsx)$/,
          exclude: /node_modules/,
          use: [
            {
              loader: 'babel-loader',
              options: {
                envName: mode
              }
            }
          ]
        }
      ]
    },
    plugins: [
      new HTMLWebpackPlugin({
        template: './src/ide.html',
        filename: 'ide.html'
      }),
      new ESLintWebpackPlugin({
        extensions: ['js', 'jsx']
      }),
      new CopyWebpackPlugin({
        patterns: [
          {
            from: path.join(__dirname, 'node_modules', 'mathjax'),
            to: path.join(__dirname, 'ide', 'mathjax')
          },
          {
            from: path.join(__dirname, 'node_modules', '@mathjax', 'mathjax-newcm-font'),
            to: path.join(__dirname, 'ide', 'mathjax-newcm-font')
          },
          {
            from: path.join(__dirname, 'node_modules', '@mathjax', 'mathjax-stix2-font'),
            to: path.join(__dirname, 'ide', 'mathjax-stix2-font')
          }
        ]
      }),
      new ArchiveSystemFilesWebpackPlugin(),
      new PublishSystemFilesWebpackPlugin(),
      new GenerateBOMWebpackPlugin()
    ],
    mode: mode
  };
}

#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { newSpec, validateSpec } from '../assets/editor/core/model.mjs'

try {
  const [name, title = name, ...rest] = process.argv.slice(2)
  if (!name || !/^[\p{L}\p{N}][\p{L}\p{N}_-]{0,63}$/u.test(name) || rest.length) {
    throw Error('Usage: node init.mjs <workspace-name> [title]')
  }
  const model = validateSpec(newSpec(title))
  const root = resolve('ae', 'spec', name)
  if (existsSync(root)) throw Error('工作区已存在，请在原目录继续编辑')
  mkdirSync(root, { recursive: true })
  cpSync(fileURLToPath(new URL('../assets/editor', import.meta.url)), root, { recursive: true, force: false, errorOnExist: true })
  renameSync(join(root, 'dependency-lock.json'), join(root, 'package-lock.json'))
  for (const part of ['assets', 'catalog']) mkdirSync(join(root, part))
  writeFileSync(join(root, 'spec.json'), JSON.stringify(model, null, 2) + '\n', { flag: 'wx' })
  console.log(root)
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}

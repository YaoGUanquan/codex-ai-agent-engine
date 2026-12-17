import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const assets = fileURLToPath(new URL('../skills/ae-backend/assets/lint/', import.meta.url))
const cwd = mkdtempSync(join(tmpdir(), 'native-lint-'))
const write = (name, body) => writeFileSync(join(cwd, name), body)
function check(command, args, pattern, failing) {
  const result = spawnSync(command, args, { cwd, timeout: 120000, encoding: 'utf8', windowsHide: true })
  if (result.error) throw result.error
  const text = result.stderr + result.stdout
  if (failing) assert.match(text, pattern)
  else {
    assert.equal(result.status, 0, text)
    assert.doesNotMatch(text, pattern)
  }
}
function python(bad) {
  write('client.py', `import requests\nasync def fetch():\n    return ${bad ? 'requests.get("/")' : '1'}\n`)
  check('ruff', ['check', '--output-format=json', '--config', join(assets, 'python/ruff.toml'), 'client.py'], /ASYNC210/, bad)
}
function go(bad) {
  write('work.go', `package example\nimport "context"\nfunc work(){ ctx, ${bad ? '_' : 'cancel'} := context.WithCancel(context.Background())\n_ = ctx\n${bad ? '' : 'defer cancel()'}\n}\n`)
  check('go', ['vet', '-lostcancel', 'work.go'], /cancel function|context leak/, bad)
}
function rust(bad) {
  write('lib.rs', `use std::sync::Mutex;\nasync fn work() {}\npub async fn task(m:&Mutex<u8>){\n ${bad ? '' : '{'} let _guard=m.lock().unwrap(); ${bad ? '' : '}'} work().await;\n}`)
  check('clippy-driver', ['--edition=2021', '--crate-type=lib', '-Dclippy::await_holding_lock', 'lib.rs'], /await_holding_lock|MutexGuard/, bad)
}
function clang(language, bad) {
  const cpp = language === 'cpp'
  const file = cpp ? 'example.cpp' : 'example.c'
  const c = `void *malloc(__SIZE_TYPE__); void free(void*); void f(void){void *p=malloc(8); ${bad ? '' : 'free(p);'}}`
  const cxx = `namespace std { struct basic_string_view {}; using string_view = basic_string_view; struct string { ~string(); operator string_view() const; }; }\nvoid f(){std::string stable; std::string_view v = ${bad ? 'std::string()' : 'stable'};}`
  write(file, cpp ? cxx : c)
  write('compile_commands.json', JSON.stringify([{ directory: cwd, file: join(cwd, file), arguments: [cpp ? 'clang++' : 'clang', '-c', file] }]))
  check('clang-tidy', [`--config-file=${join(assets, 'native/clang-tidy.yml')}`, '-p', cwd, file], cpp ? /bugprone-dangling-handle/ : /clang-analyzer-unix.Malloc\]/, bad)
}
function csharp(bad) {
  write('example.csproj', '<Project Sdk="Microsoft.NET.Sdk"><PropertyGroup><TargetFramework>net8.0</TargetFramework><EnableNETAnalyzers>true</EnableNETAnalyzers></PropertyGroup></Project>')
  write('.editorconfig', 'root = true\n[*.cs]\ndotnet_diagnostic.CA1851.severity = error\n')
  write('Example.cs', `using System.Collections.Generic; using System.Linq; public class Example { public int Count(IEnumerable<int> input){var a = input${bad ? '' : '.ToArray()'};return a.Count()+a.Sum();} }`)
  check('dotnet', ['build', '--nologo', '-p:NuGetAudit=false'], /CA1851/, bad)
}
try {
  const lang = process.argv[2]
  const run = { python, go, rust, c: bad => clang('c', bad), cpp: bad => clang('cpp', bad), csharp }[lang]
  run(true)
  run(false)
  console.log(`${lang} native diagnostics verified on violating and corrected inputs.`)
} finally {
  rmSync(cwd, { recursive: true, force: true })
}

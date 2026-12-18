#!/usr/bin/env bash
set -eu
if [[ ! ${1:-} =~ ^[a-p]{32}$ ]]; then
  echo "Usage: bash serve-local.sh <extension-id-from-chrome>" >&2
  exit 1
fi
if [[ -z ${OLLAMA_MODELS:-} && ! -d "$HOME/.ollama/models" && -r /usr/share/ollama/.ollama/models ]]; then
  export OLLAMA_MODELS=/usr/share/ollama/.ollama/models
fi
export OLLAMA_HOST=127.0.0.1:11435
export OLLAMA_ORIGINS="chrome-extension://$1"
exec ollama serve

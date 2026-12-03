#!/bin/zsh
# Recoge solo artículos autorizados expresamente en Flow. Ejecutar este archivo no los autoriza.
# Se abre un Chrome: si te pide entrar en LinkedIn, inicia sesión tú y el robot sigue solo.
export PATH="/usr/local/bin:/opt/homebrew/bin:$HOME/.npm-global/bin:$PATH"
cd "$(dirname "$0")" || exit 1
node robot.mjs --publicar 2>&1 | tee -a robot.log
echo
read -k1 "?Pulsa una tecla para cerrar…"

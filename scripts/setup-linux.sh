#!/usr/bin/env bash
# Set up a Linux machine to build and preview the AIMEB website locally.
# Tested target: Ubuntu 22.04/24.04 and Debian 12 (also works under WSL2).
# Usage:  ./scripts/setup-linux.sh        (asks for sudo once, for apt)
set -euo pipefail
cd "$(dirname "$0")/.."

if command -v apt-get >/dev/null 2>&1; then
  echo "==> Installing Ruby and build tools with apt"
  sudo apt-get update
  sudo apt-get install -y ruby-full build-essential zlib1g-dev git
elif command -v dnf >/dev/null 2>&1; then
  echo "==> Installing Ruby and build tools with dnf"
  sudo dnf install -y ruby ruby-devel gcc gcc-c++ make redhat-rpm-config zlib-devel git
elif command -v pacman >/dev/null 2>&1; then
  echo "==> Installing Ruby and build tools with pacman"
  sudo pacman -S --needed --noconfirm ruby base-devel git
else
  echo "Unsupported package manager: install Ruby 3.x, a C compiler and make, then re-run." >&2
  exit 1
fi

echo "==> Ruby: $(ruby -v)"
# Keep gems inside the project, so nothing is installed system-wide.
gem install --user-install bundler --no-document
export PATH="$(ruby -e 'print Gem.user_dir')/bin:$PATH"
bundle config set --local path vendor/bundle
bundle install

cat <<MSG

Done. Next steps:
  make serve     # preview at http://localhost:4000 (rebuilds as you edit)
  make check     # build the site and check its links and HTML

If 'bundle' is not found in a new terminal, add this line to ~/.bashrc:
  export PATH="$(ruby -e 'print Gem.user_dir')/bin:\$PATH"
MSG

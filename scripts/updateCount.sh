#!/bin/bash
#
# Count total image downloads for jauderho on Docker Hub and GHCR, and write
# the sum into the Downloads badge in README.md (same line as the OpenSSF
# Scorecard badge). Commits and pushes when the count changes.
#
#   Docker Hub: pull_count from the public repositories API.
#   GHCR:       no API exposes download counts. The packages linked to the
#               dockerfiles repo are listed from the profile's packages tab
#               (which only shows rounded counts such as "183k"), and each
#               package's exact "Total downloads" is read from its page.
#
# Usage: scripts/updateCount.sh [--dryrun]
#
# Switches:
#   --dryrun   Print the counts and the badge without editing or committing
#
# Dependencies: curl, jq, git
#
set -euo pipefail
IFS=$'\n\t'

OWNER=jauderho
REPO=dockerfiles
README=README.md

DRYRUN=false
for arg in "$@"; do
	case "$arg" in
		--dryrun) DRYRUN=true ;;
		*) echo "Unknown argument: $arg" >&2; exit 1 ;;
	esac
done

cd "$(dirname "$0")/.."

fetch() {
	curl -fsSL --proto "=https" --retry 3 --retry-delay 5 --retry-all-errors --max-time 60 "$1"
}

# ---------------------------------------------------------------------------
# Docker Hub
# ---------------------------------------------------------------------------

hub_total=0
hub_repos=0
url="https://hub.docker.com/v2/repositories/${OWNER}/?page_size=100"
while [ -n "$url" ] && [ "$url" != "null" ]; do
	page=$(fetch "$url")
	n=$(jq '[.results[].pull_count] | add // 0' <<<"$page")
	c=$(jq '.results | length' <<<"$page")
	hub_total=$((hub_total + n))
	hub_repos=$((hub_repos + c))
	url=$(jq -r '.next' <<<"$page")
done

# ---------------------------------------------------------------------------
# GHCR
# ---------------------------------------------------------------------------

pkgs=""
p=1
while :; do
	found=$(fetch "https://github.com/${OWNER}?tab=packages&repo_name=${REPO}&page=${p}" \
		| grep -oE "href=\"/users/${OWNER}/packages/container/package/[^\"]+\"" \
		| sed -E 's#.*/package/([^"]+)"#\1#' | sort -u || true)
	[ -z "$found" ] && break
	pkgs=$(printf '%s\n%s\n' "$pkgs" "$found" | sed '/^$/d' | sort -u)
	p=$((p + 1))
	[ "$p" -gt 50 ] && { echo "Too many package pages" >&2; exit 1; }
done

ghcr_total=0
ghcr_pkgs=0
for pkg in $pkgs; do
	# <span>Total downloads</span> is followed by <h3 title="12345">12.3K</h3>
	n=$(fetch "https://github.com/users/${OWNER}/packages/container/package/${pkg}" \
		| grep -A1 'Total downloads' | grep -oE 'title="[0-9]+"' | head -1 | tr -dc '0-9' || true)
	if [ -z "$n" ]; then
		echo "No download count for ghcr.io/${OWNER}/${pkg}" >&2
		exit 1
	fi
	ghcr_total=$((ghcr_total + n))
	ghcr_pkgs=$((ghcr_pkgs + 1))
done

[ "$hub_repos" -gt 0 ] || { echo "No Docker Hub repos found" >&2; exit 1; }
[ "$ghcr_pkgs" -gt 0 ] || { echo "No GHCR packages found" >&2; exit 1; }

total=$((hub_total + ghcr_total))

# ---------------------------------------------------------------------------
# Badge
# ---------------------------------------------------------------------------

# 8314969 -> 8.3M, 10250 -> 10.3K
human=$(awk -v n="$total" 'BEGIN {
	if (n >= 1e9) printf "%.1fB", n / 1e9
	else if (n >= 1e6) printf "%.1fM", n / 1e6
	else if (n >= 1e3) printf "%.1fK", n / 1e3
	else printf "%d", n }')

badge="[![Downloads](https://img.shields.io/badge/downloads-${human}-blue)](https://hub.docker.com/u/${OWNER})"

echo "Docker Hub: ${hub_total} pulls across ${hub_repos} repos"
echo "GHCR:       ${ghcr_total} downloads across ${ghcr_pkgs} packages"
echo "Total:      ${total} (${human})"
echo "Badge:      ${badge}"

if $DRYRUN; then
	exit 0
fi

tmp=$(mktemp)
awk -v badge="$badge" '
	/^\[!\[OpenSSF Scorecard\]/ {
		sub(/ \[!\[Downloads\]\([^)]*\)\]\([^)]*\)/, "")
		$0 = $0 " " badge
		done = 1
	}
	{ print }
	END { if (!done) exit 1 }
' "$README" >"$tmp" || { rm -f "$tmp"; echo "Scorecard badge line not found in ${README}" >&2; exit 1; }
mv "$tmp" "$README"

if git diff --quiet -- "$README"; then
	echo "Badge unchanged"
	exit 0
fi

git add "$README"
git commit -S -s -m "Updated download count to ${human} (${total})"
git push

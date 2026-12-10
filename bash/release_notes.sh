# Body of the GitHub Release page (markdown), printed on stdout.
#
#   /bin/bash bash/release_notes.sh <tag> <owner/repository> [branch]
#
# examples (from the root of the project):
#   /bin/bash bash/release_notes.sh v2.2.3 stopsopa/LaymanSync multiple > release_notes.md
#   /bin/bash bash/release_notes.sh v2.2.3 stopsopa/LaymanSync      # without the link to the download page
#
# The body consists of:
#   1. section "## <tag>" of changelog.md (skipped when there is no such section)
#   2. link to the download page of the branch (only when the branch is given)
#   3. link to the list of commits since the previous tag (only when there is a previous tag)
#
# Used by .github/workflows/release.yml (job create-release). To see the result before a release:
# xx "release notes preview" [tag]

_SHELL="$(ps -p $$ -o comm=)"; # bash || sh || zsh
_SHELL="$(basename ${_SHELL//-/})"
case ${_SHELL} in
  zsh)
    _DIR="$( cd "$( dirname "${(%):-%x}" )" && pwd -P )"
    ;;
  sh)
    _DIR="$( cd "$( dirname "${0}" )" && pwd -P )"
    ;;
  *)
    _DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd -P )"
    ;;
esac
_ROOT="$(cd "${_DIR}/.." && pwd)"

TAG="${1}"
REPOSITORY="${2}"
BRANCH="${3}"

if [[ -z "${TAG}" || -z "${REPOSITORY}" ]]; then
  echo "${0} error: usage: /bin/bash bash/release_notes.sh <tag> <owner/repository> [branch] - got TAG=>${TAG}< REPOSITORY=>${REPOSITORY}<" >&2
  exit 1
fi

# 1. everything between "## <tag>" and the next "## " heading
CHANGES=""
if [[ -f "${_ROOT}/changelog.md" ]]; then
  CHANGES="$(awk -v tag="${TAG}" '
    /^## / { found = ($2 == tag); next }
    found { print }
  ' "${_ROOT}/changelog.md")"
fi

if [[ -n "${CHANGES//[[:space:]]/}" ]]; then
  cat <<EEE
${CHANGES}

EEE
fi

# 2. stopsopa/LaymanSync -> https://stopsopa.github.io/LaymanSync/<branch>/download.html
if [[ -n "${BRANCH}" ]]; then
  OWNER="${REPOSITORY%%/*}"
  NAME="${REPOSITORY#*/}"
  cat <<EEE
### Download

Installer for your system: [download page](https://${OWNER}.github.io/${NAME}/${BRANCH}/download.html), or pick the file from **Assets** below.

EEE
fi

# 3. the newest older tag reachable from this one (the tag itself may not exist yet: preview before a release)
REF="${TAG}"
if ! git -C "${_ROOT}" rev-parse -q --verify "refs/tags/${TAG}" > /dev/null 2>&1; then
  REF="HEAD"
fi

PREVIOUS="$(git -C "${_ROOT}" tag -l --merged "${REF}" --sort=v:refname 2> /dev/null | grep -E '^v?[0-9]+\.[0-9]+\.[0-9]+$' | grep -v -x "${TAG}" | tail -n 1)"

if [[ -n "${PREVIOUS}" ]]; then
  cat <<EEE
**All commits:** [${PREVIOUS}...${TAG}](https://github.com/${REPOSITORY}/compare/${PREVIOUS}...${TAG})
EEE
fi

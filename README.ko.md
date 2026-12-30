<p align="center">
  <img src="docs/images/icon-192.png" width="96" height="96" alt="MDWN 앱 아이콘">
</p>

<h1 align="center">MDWN</h1>

<p align="center">이미 가지고 있는 폴더에서 바로 쓰는 macOS용 마크다운 편집기.</p>

<p align="center">
  <a href="https://github.com/hgwk/mdwn/releases/latest"><img src="https://img.shields.io/github/v/release/hgwk/mdwn" alt="최신 배포"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="라이선스: MIT"></a>
  <img src="https://img.shields.io/badge/platform-macOS%2013.3%2B-lightgrey" alt="플랫폼: macOS 13.3 이상">
  <img src="https://img.shields.io/badge/arch-Apple%20Silicon-lightgrey" alt="아키텍처: Apple Silicon">
</p>

<p align="center"><a href="README.md">English</a> · <b>한국어</b></p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.png">
    <img src="docs/images/hero-light.png" width="860" alt="Launch plan 문서를 연 MDWN: 제목, 콜아웃, 표, 할 일이 그려져 있고 사이드바에 폴더가 보인다">
  </picture>
</p>


폴더를 열면 그 안의 마크다운 파일을 읽고 쓸 수 있고, 쓰는 동안 바로 완성된 모습으로
보입니다. 파일은 평범한 파일 그대로입니다. 전용 보관함, 데이터베이스, 계정, 동기화,
백링크 그래프, 플러그인은 없습니다.

- **한 화면에서 쓰고 읽습니다.** 제목, 표, 할 일, 코드, 수식, 다이어그램, 그림이 제자리에
  그려진 채로 열립니다. 고칠 곳을 클릭하면 그 자리만 마크다운으로 바뀌어 바로 편집합니다.
  입력한 그대로 저장합니다.
- **다른 프로그램과 함께 씁니다.** AI 에이전트나 다른 편집기가 파일을 바꾸면 몇 초 안에
  본문과 사이드바에 표시합니다. 저장하지 않은 글을 덮지 않고, 읽던 줄도 그대로 둡니다.
- **빨리 찾습니다.** 이름 일부로 문서를 열고, 모든 파일에서 검색하고, 제목으로 이동하고,
  모든 명령을 이름으로 실행합니다.
- **터미널에서도 씁니다.** `mdwn plan.md:42`는 문서를 42번째 줄에서 엽니다. 에이전트는
  지금 선택한 글이 무엇인지 물어볼 수 있습니다.

이 문서는 주요 기능을 추린 것입니다. 모든 기능과 세부 동작은 [영어 README](README.md)에 있습니다.
앱 메뉴는 영어입니다.

## 설치

**Apple Silicon** Mac과 **macOS 13.3 이상**이 필요합니다.

> **AI 에이전트에게 설치 맡기기:** Claude Code, Codex, Gemini CLI에 아래 한 줄을 붙여 넣으세요.
>
> ```text
> Read https://raw.githubusercontent.com/hgwk/mdwn/master/llms.txt and install MDWN on this Mac.
> ```

### Homebrew

```sh
brew install --cask hgwk/tap/mdwn
```

처음 여는 방법은 아래 3번과 같습니다. `mdwn` 명령도 함께 설치됩니다.

### 내려받기

1. [Releases](https://github.com/hgwk/mdwn/releases/latest)에서 `MDWN-<버전>-arm64.zip`을 받아
   압축을 풉니다.
2. `MDWN.app`을 `/Applications`로 옮깁니다.
3. 앱을 엽니다. Apple 공증을 받지 않은 앱이라 처음에는 macOS가 막습니다.
   **시스템 설정 → 개인정보 보호 및 보안**에서 아래로 내려 **그래도 열기**를 누르세요
   ([Apple 안내](https://support.apple.com/ko-kr/102445)). 터미널에서는 이렇게 합니다.

   ```sh
   xattr -dr com.apple.quarantine /Applications/MDWN.app
   ```

받은 파일을 확인하려면 `.sha256` 파일을 zip과 같은 폴더에 두고
`shasum -a 256 -c MDWN-<버전>-arm64.zip.sha256`을 실행하세요.

### 소스에서 빌드

자기 Mac에서 빌드한 앱은 macOS가 막지 않습니다. Xcode Command Line
Tools(`xcode-select --install`), Go 1.25 이상, Node.js 22.12 이상이 필요합니다.

```sh
git clone https://github.com/hgwk/mdwn && cd mdwn
make deps      # 프런트엔드 패키지와 Wails
make install   # 빌드한 뒤 /Applications/MDWN.app을 교체
open /Applications/MDWN.app
```

MDWN이 켜져 있으면 `make install`은 앱을 닫지 않고 멈춥니다.

## 쓰는 법

`Cmd+O`로 폴더를 고르면 `.md`와 `.markdown` 파일이 사이드바에 나옵니다. `Cmd+N`은 새
문서입니다. 저장은 저절로 됩니다. 입력을 멈추면 저장하고, 계속 쓰는 중에도 적어도 5초마다
저장합니다.

모든 명령은 메뉴 막대와 명령 팔레트(`Cmd+Shift+P`)에 같은 이름으로 있습니다. Command 키만
잠시 누르고 있으면 단축키가 보입니다.

### 쓰기

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/blocks-dark.png">
    <img src="docs/images/blocks-light.png" width="860" alt="문서 안에 그려진 Mermaid 다이어그램, 수식, 코드 블록">
  </picture>
</p>

- 표, 콜아웃(`> [!NOTE]`), 각주, 태그, TeX 수식, `mermaid` 다이어그램, 그림, README에 자주
  쓰는 HTML을 그립니다. 문서에 든 HTML은 실행하지 않습니다.
- `Cmd+B`는 굵게, `Cmd+I`는 기울임, `Cmd+K`는 링크, `Cmd+L`은 할 일입니다.
  `Cmd+Option+1`~`6`은 제목, `0`은 본문입니다.
- 표에서 Tab은 다음 칸, Enter는 아래 칸으로 가고, 끝에서는 줄을 더합니다.
- `Option+위/아래`는 줄이나 목록 항목을 옮기고, Shift를 더하면 복사합니다.
- `](`를 입력하면 폴더의 문서를, `](#`를 입력하면 이 문서의 제목을 제안합니다.
- 웹이나 워드프로세서에서 복사한 글은 마크다운으로 붙습니다. `Cmd+Shift+V`는 글자만
  붙입니다. 그림을 붙이면 문서 옆에 새 파일로 저장합니다.
- `Cmd+Shift+C`는 Google Docs, Mail, Slack에 붙일 수 있게 서식째 복사합니다.
- `Cmd+Option+P`는 문서 전체를 인쇄하거나 PDF로 저장합니다.

### 찾기

| 단축키 | 하는 일 |
|---|---|
| `Cmd+P` | 이름이나 폴더 일부로 문서 열기 |
| `Cmd+Shift+F` | 폴더의 모든 문서에서 검색 |
| `Cmd+F` | 문서 안에서 찾기와 바꾸기(정규식 가능) |
| `Cmd+Shift+O` | 제목으로 이동 |
| `Cmd+Option+\` | 문서 옆에 제목 목록 표시 |
| `Cmd+Option+왼쪽/오른쪽` | 앞서 본 문서로 가기, 돌아오기 |
| `Cmd+Option+O` | 최근 폴더 10개 |

### 다른 프로그램이 바꾼 파일

- 바뀐 줄은 본문 왼쪽에, 바뀐 문서는 사이드바와 탭에 표시합니다. 아래쪽의 개수를 누르면
  전후를 비교하고, `Cmd+Option+N`은 바뀐 다음 문서를 엽니다.
- 왼쪽 표시를 누르면 바뀌기 전 글이 뜹니다. 그 부분만 되돌리거나 그대로 둘 수 있습니다.
- 쓰고 있던 문서가 바뀌면 그 내용을 받아들이고 표시합니다. 내가 쓴 부분과 겹치거나 문서의
  끝이 바뀌는 등 안전하게 합칠 수 없으면 어느 쪽을 남길지 묻습니다.
- 실행 취소는 내가 쓴 것만 되돌립니다.
- 다른 프로그램이 문서를 쓰는 중이면 기다렸다가 저장합니다.

### 지난 버전과 복구

- **파일 > 이전 버전…** 에서 이전 글을 지금 글과 나란히 보고 되돌릴 수 있습니다. 저장이
  이전 글을 바꿀 때 남깁니다. 내가 쓴 글은 약 10분마다, 다른 프로그램이 쓴 글은 매번입니다.
  하루 동안은 시간별로, 30일 동안은 날짜별로 보관합니다. macOS의 버전 저장소를 쓰므로 일부
  외장·네트워크 드라이브에서는 남지 않습니다.
- 저장하지 못한 글은 `~/Library/Application Support/MDWN/Recovery`에 사본을 두고, 다음에 켤
  때 비교하거나 복원하게 합니다.

### 언어

영어, 한국어, 일본어를 씁니다. 시스템 언어를 따르며, 설정(`Cmd+,`)의 **언어**에서 따로 고를 수도
있습니다. 바꾼 언어는 MDWN을 다음에 열 때 적용됩니다.

**MDWN > 새 버전 확인…** 은 브라우저로 공개 페이지를 엽니다. 앱은 인터넷에 접속하지 않습니다.

## 명령줄과 AI 에이전트

앱이 곧 `mdwn` 명령입니다. **설정 > 터미널 명령**에서 `~/.local/bin/mdwn`으로
연결합니다.

```sh
mdwn notes/plan.md:42        # 문서를 그 줄에서 열기(꺼져 있으면 MDWN을 켭니다)
mdwn ~/notes                 # 폴더 열기
mdwn --wait draft.md         # 탭을 닫을 때까지 기다리기
mdwn --note "3절만 봐주세요" --from Claude plan.md  # 문서 위에 메모 띄우기
mdwn diff old.md new.md      # 두 문서를 나란히 비교
mdwn current --json          # 지금 보는 폴더, 문서, 커서 줄, 탭
mdwn selection --json        # 지금 선택한 글
mdwn skill setup             # 이 컴퓨터의 AI 에이전트에게 사용법 알려 주기
```

- 문서를 고치는 명령은 없습니다. 에이전트는 디스크의 파일을 고치고, MDWN은 그 변화를
  따라갑니다.
- 명령은 내 계정만 열 수 있는 소켓으로 앱과 통신하며, 네트워크로 나가지 않습니다.
- `Cmd+Shift+Option+C`는 지금 문서와 선택한 줄을 `@/notes/plan.md#L12-20`처럼 복사합니다.
  `Cmd+Option+K`는 이 참조를 열려 있는 rex나 tmux 창의 입력줄에 넣습니다. "이 문단 줄여 줘"
  같은 메모도 함께 보낼 수 있습니다. Return은 누르지
  않습니다.

## 개발

Go와 Wails 2, React, TypeScript, CodeMirror 6로 만들었습니다. 저장소 규칙은
[AGENTS.md](AGENTS.md)에 있습니다.

```sh
make deps      # 필요한 패키지와 Wails 설치
wails dev      # 소스 변경을 따라가는 앱
make test      # 형식, vet, Go와 프런트엔드 시험
```

## 라이선스

[MIT](LICENSE). 함께 쓰인 패키지의 라이선스는
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 있습니다.

# PublicShell에 `nav` 속성 추가

`webapp/src/ui/index.tsx`:

```tsx
export function PublicShell({ home = "#/", nav, actions, footer, narrow, children }: { home?: string; nav?: React.ReactNode; actions?: React.ReactNode; footer?: React.ReactNode; narrow?: boolean; children: React.ReactNode }) {
  return <div className="ui-public">
    <header className="ui-public__bar">
      <a href={home} aria-label="Read X 첫 화면"><Brand /></a>
      {nav}
      {actions && <div className="ui-public__actions">{actions}</div>}
    </header>
    ...
```

머리줄은 이미 `justify-content: space-between`이라, 가운데 끼운 `nav`가 로고와 버튼 사이에 놓인다. 다른 공개 화면(전체 기능·안내문·디자인 가이드)은 `nav`를 주지 않으므로 지금 모습 그대로다.

`src/ui/README.md` 부품 목록의 PublicShell 설명에 "`nav`: 머리줄 가운데 둘 구역 바로가기(선택)"를 추가한다.

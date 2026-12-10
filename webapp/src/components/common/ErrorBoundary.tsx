import { useCoursewareStore } from '../../store/useCoursewareStore';
import React, { Component, ErrorInfo, ReactNode } from 'react';
import { Button, Disclosure } from '../../ui';
import '../../next/public.css';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught React Error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleResetStorage = () => {
    try {
      useCoursewareStore.getState().setActiveRole('landing');
      useCoursewareStore.getState().setStudentMode('portal');
    } catch { /* Storage can be unavailable; never delete records to recover navigation. */ }
    // 앱이 하위 경로에 올라가 있어도 같은 문서의 첫 화면으로 돌아간다.
    window.location.href = window.location.pathname;
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="pb-error">
          <div className="pb-error__card" role="alert">
            <h1>화면을 그리다가 문제가 생겼어요</h1>
            <p>읽기 기록은 지우지 않았어요. 처음 화면으로 돌아가거나 새로고침해 주세요.</p>
            <Disclosure summary="문제 내용 보기">
              <pre>{this.state.error?.name}: {this.state.error?.message}{"\n"}{this.state.error?.stack}{this.state.errorInfo?.componentStack}</pre>
            </Disclosure>
            <div className="ui-form__actions">
              <Button onClick={this.handleResetStorage}>기록을 보존하고 처음으로</Button>
              <Button variant="secondary" onClick={this.handleReload}>새로고침</Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

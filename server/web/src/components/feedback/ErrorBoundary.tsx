import type { ParentProps } from 'solid-js'
import { AlertCircle, RefreshCw } from '@lucide/solid'
import { Errored } from 'solid-js'
import { errorMessage } from '../../lib/errors'
import { Button } from '../ui/Button'
import { Card } from '../ui/Card'

export function ErrorBoundary(props: ParentProps<{ fallbackTitle?: string }>) {
  return (
    <Errored
      fallback={(error, reset) => (
        <div class="flex h-full min-h-[400px] w-full items-center justify-center p-6">
          <Card class="max-w-lg border border-danger/30 bg-danger-soft/10 p-6">
            <div class="flex items-start gap-4">
              <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
                <AlertCircle class="size-5" />
              </div>
              <div class="flex-1 space-y-2">
                <h3 class="text-base font-semibold text-foreground">{props.fallbackTitle || '面板组件渲染异常'}</h3>
                <p class="text-xs text-muted">捕获到未处理的渲染异常，已自动阻止全页面白屏崩溃：</p>
                <div class="cp-scroll max-h-32 overflow-auto rounded-lg bg-black/40 p-2 font-mono text-[11px] text-danger">
                  {errorMessage(error)}
                </div>
                <div class="flex gap-3 pt-2">
                  <Button size="sm" variant="secondary" class="gap-1.5" onClick={() => reset()}>
                    <RefreshCw class="size-3.5" />
                    重置当前视图
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => window.location.reload()}>
                    刷新页面
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        </div>
      )}
    >
      {props.children}
    </Errored>
  )
}

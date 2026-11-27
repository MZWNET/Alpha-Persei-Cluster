import { BookOpen, ShieldAlert, ShieldCheck, Terminal, Wifi, CheckCircle2 } from '@lucide/solid'
import { IconBadge } from '../../components/layout/IconBadge'
import { Section } from '../../components/layout/Section'
import { Button } from '../../components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/Card'
import { AccordionItem } from './Accordion'

export function SupportContent(props: { consoleUrl: string }) {
  return (
    <div class="space-y-4">
      <Card>
        <CardHeader class="flex-row items-center justify-between gap-4 pb-2">
          <div class="space-y-1">
            <CardTitle class="flex items-center gap-2 text-base">
              <IconBadge icon={Terminal} tone="accent" size="sm" />
              前往控制台
            </CardTitle>
            <p class="text-xs text-muted">在控制台中查看详情数据</p>
          </div>
          <Button size="sm" onClick={() => window.open(props.consoleUrl, '_blank')}>
            直通控制台
          </Button>
        </CardHeader>
        <CardContent class="min-w-0 pt-2 text-xs leading-relaxed text-muted">
          回环服务直通路径：
          <code class="break-all rounded bg-surface-secondary px-1.5 py-0.5 font-mono text-accent">
            {props.consoleUrl}
          </code>
        </CardContent>
      </Card>

      <Section title="高频排障常见疑问 (FAQ)" description="客户端报错、网络连接、引导卡死与局域网接入处理指南">
        <div class="space-y-2">
          <AccordionItem title="1. 游戏启动弹窗网络连接失败并附带4开头错误码">
            <p>
              • <strong>证书未安装</strong>：首次在新计算机运行必须导入本地根证书 <code>sdk_ca.crt</code>{' '}
              至“受信任的根证书颁发机构”；
            </p>
            <p>
              • <strong>特权端口被占用</strong>：请核查本机的 <code>80</code> (HTTP)、<code>443</code> (HTTPS)、
              <code>8102</code> (网关) 与 <code>8105</code> (游戏服务) 端口是否被其他软件（如 IIS、Apache、Nginx
              等）占用；
            </p>
            <p>
              • <strong>域名劫持未生效</strong>：请确认桌面启动壳已正常接管或系统 HOSTS 文件包含{' '}
              <code>127.0.0.1 open.ys4fun.com</code> 等回环映射条目。
            </p>
          </AccordionItem>
          <AccordionItem title="2. 关于卡死">
            <p>卡死问题发生多样，现如今已经基本杜绝了“网络连接失败”类卡死，但是不保证不出现loading遮罩卡死。</p>
          </AccordionItem>
          <AccordionItem title="3. 如何调整移转之辉、体力与抽卡探测凭证？">
            <p>
              控制面板不提供数据库直改，资源只能在 GM 控制台的 <strong>【资源背包】</strong> 中选中后通过{' '}
              <strong>【邮件系统】</strong> 发送，不可撤销。详细常用货币可以在数据库的currency表中修改具体数据
            </p>
          </AccordionItem>
          <AccordionItem title="4. 移动端真机（iOS / Android）如何连入当前电脑服务端？">
            <p>
              确保移动端与宿主电脑处于同一个 Wi-Fi
              局域网内。在手机端将连接的WIFI的DNS改为手动，DNS地址为计算机在本局域网中的IP，在手机浏览器中输入CMD打印出的描述文件安装信任证书并在iPhone中信任即可。
            </p>
          </AccordionItem>
        </div>
      </Section>
    </div>
  )
}

export function PermissionContent() {
  return (
    <div class="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={Terminal} tone="warning" size="sm" />
            为什么启动服务需要“以管理员身份运行”？
          </CardTitle>
          <p class="text-xs text-muted">端口特权规范与无感拦截机制说明</p>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>
            《深空之眼》原版游戏客户端在启动自检与登录认证阶段，强制通过标准的 <code>80 (HTTP)</code> 与{' '}
            <code>443 (HTTPS)</code> 端口发起域名校验。
          </p>
          <p>进行HOST劫持需要提权</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={Wifi} tone="accent" size="sm" />
            127.0.0.1 本地回环网络隔离保证
          </CardTitle>
          <p class="text-xs text-muted">网络流量封闭流转，杜绝公网外联与穿透</p>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>
            单机仿真服务仅监听本地环回网络（Loopback Adapter，即 <code>127.0.0.1</code> / <code>localhost</code>
            ）以及指定的局域网网段。
          </p>
          <p>
            <strong>严正承诺：</strong>本程序不会访问外置其他网站，CDN穿透针对的是挂全局T的场景。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={ShieldCheck} tone="success" size="sm" />
            自签根证书（Root CA）的安全性阐述
          </CardTitle>
          <p class="text-xs text-muted">单向域名沙盒约束，不干涉系统其他 HTTPS 通信</p>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>
            为满足客户端原生 HTTPS 链路的 TLS 加密验证，安装包内附带了本地自签名的 <code>AetherGazer V5 Root CA</code>{' '}
            根证书。
          </p>
          <p>
            该证书仅对特定的游戏私有域名（如 <code>*.ys4fun.com</code>、<code>soboten.com</code>
            ）建立本地信任，其专用私钥完整存放在宿主服务端内。它绝不会影响系统日常对银行、微信、支付宝等公网正规站点的安全信任链。
          </p>
        </CardContent>
      </Card>
    </div>
  )
}

export function PrivacyContent() {
  return (
    <div class="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={CheckCircle2} tone="success" size="sm" />
            整个服务器数据源是库驱动的，除了配置文件外，其他数据都在库里，可以自己改
          </CardTitle>
          <p class="text-xs text-muted">理论上是一个脱机程序。</p>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={ShieldAlert} tone="accent" size="sm" />
            没有后台数据采集，我自己的服务器忙着重构呢，这只是纯爱好。
          </CardTitle>
          <p class="text-xs text-muted">原版客户端的很多请求在这里默认批准被空函数吃掉。设备标识不会外流。</p>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>人机验证触发的鉴权程序有一套重放攻击方案，因为TOKEN空载成功已经上线，理论上不会触发。</p>
        </CardContent>
      </Card>
    </div>
  )
}

export function TermsContent() {
  return (
    <div class="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={BookOpen} tone="default" size="sm" />§ 1. 技术研究与非商业化声明
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>纯拿着玩的项目，仅用于软件学习交流，下载后于24小时内删除。不得牟利。</p>
          <p>
            <strong>声明：</strong>
            严禁任何个人或组织将本程序、配套服务端及相关工具链用于任何形式的商业转售牟利、付费代理、搭建公开联运或任何破坏他人计算机信息系统之行为。
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={ShieldAlert} tone="warning" size="sm" />§ 2. 知识产权与版权归属声明
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>
            《深空之眼》（Aether Gazer）游戏客户端内的一切美术立绘、3D 角色模型、音频音效、UI
            界面素材、世界观设定及文案商标等合法知识产权，均全权归原开发商及发行方（勇仕网络等）所有。
          </p>
          <p>本程序不包含且不分发游戏客户端的核心私有资源，请广大玩家支持官方正版游戏！</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle class="flex items-center gap-2 text-base">
            <IconBadge icon={ShieldCheck} tone="accent" size="sm" />§ 3. 免责声明
          </CardTitle>
        </CardHeader>
        <CardContent class="space-y-2 text-xs leading-relaxed text-muted">
          <p>
            本程序仅供个人学习交流使用，不承担任何因使用本程序而产生的直接或间接损失。使用者需自行承担使用本程序可能带来的所有风险。
          </p>
        </CardContent>
      </Card>

      <div class="flex flex-wrap items-center justify-between gap-4 border-t border-separator pt-4 text-xs text-muted">
        <div class="flex items-center gap-2">
          <span class="inline-block size-2 animate-pulse rounded-full bg-success" />
          <span>你不说就证明已生效喽（Ciallo～(∠・ω&lt; )⌒☆） (PERMANENT)</span>
        </div>
        <div class="flex items-center gap-2 rounded-lg border border-accent/40 bg-accent-soft px-3 py-1 font-mono text-[11px] text-accent-soft-foreground">
          <ShieldCheck class="size-3.5" />
          HELA
        </div>
      </div>
    </div>
  )
}

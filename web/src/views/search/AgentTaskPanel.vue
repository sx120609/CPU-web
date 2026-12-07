<template>
  <div class="at" :class="{ 'is-docked': docked, 'is-fresh': !current }">
    <!-- ================================================================ 侧栏 -->
    <aside v-if="docked || sideOpen" class="at-side" :class="{ 'is-overlay': !docked }" :role="docked ? undefined : 'dialog'" aria-label="任务">
      <div class="at-side-top">
        <div class="at-switch" role="tablist" aria-label="拾间AI">
          <button type="button" role="tab" aria-selected="false" @click="emit('close')">对话</button>
          <button type="button" role="tab" aria-selected="true" class="is-on">任务</button>
        </div>
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="收起" @click="sideOpen = false"><SjIcon name="x" /></button>
      </div>

      <button type="button" class="at-side-new" :disabled="!options?.enabled" @click="openNew"><SjIcon name="plus" />新任务</button>

      <div class="at-side-list">
        <section v-for="group in taskGroups" :key="group.label">
          <h3>{{ group.label }}</h3>
          <div v-for="task in group.items" :key="task.id" class="at-side-item" :class="{ 'is-active': current?.id === task.id }">
            <button type="button" class="at-side-open" :title="task.title || task.goal" @click="openTask(task.id)">
              <i class="at-mark" :class="markClass(task)" :aria-label="statusText(task)"></i>
              <span>{{ task.title || task.goal }}</span>
            </button>
            <button v-if="!isActive(task.status)" type="button" class="at-side-tool" aria-label="删除这个任务" title="删除" :disabled="busy" @click="removeTask(task)"><SjIcon name="trash" /></button>
          </div>
        </section>

        <section v-if="schedules.length">
          <h3>定时</h3>
          <div v-for="item in schedules" :key="item.id" class="at-side-item is-sched" :class="{ 'is-off': !item.enabled }">
            <span class="at-side-open" :title="item.goal">
              <SjIcon name="history" />
              <span class="at-sched-copy">
                <b>{{ item.proactive ? "主动找我" : item.goal }}</b>
                <small :class="{ 'is-warn': item.lastError }">{{ item.lastError || (item.enabled ? `${item.when} · 下次 ${formatWhen(item.nextRunAt)}` : `${item.when} · 已停用`) }}</small>
              </span>
            </span>
            <button type="button" class="at-side-tool" :aria-label="item.enabled ? '停用这个定时任务' : '启用这个定时任务'" :title="item.enabled ? '停用' : '启用'" :disabled="busy" @click="toggleSchedule(item)"><SjIcon :name="item.enabled ? 'pause' : 'play'" /></button>
            <button type="button" class="at-side-tool" aria-label="删除这个定时任务" title="删除" :disabled="busy" @click="removeSchedule(item)"><SjIcon name="trash" /></button>
          </div>
        </section>

        <p v-if="options?.enabled && !tasks.length && !schedules.length" class="at-side-empty">还没有任务</p>
      </div>

      <button v-if="options?.enabled" type="button" class="at-side-foot" @click="openSettings">
        <i :class="options.key || options.platform ? 'is-ok' : 'is-off'"></i>
        <span>
          <b>{{ options.relay.name }}</b>
          <small>{{ footText }}</small>
        </span>
        <SjIcon name="gear" />
      </button>
    </aside>
    <div v-if="!docked && sideOpen" class="at-scrim" aria-hidden="true" @click="sideOpen = false"></div>

    <!-- ================================================================ 主区 -->
    <section class="at-main">
      <header class="at-head">
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="任务列表" @click="sideOpen = true"><SjIcon name="menu" /></button>
        <h2>{{ current ? current.title || "任务" : "新任务" }}</h2>
        <span class="at-gap"></span>
        <button v-if="current && isActive(current.status) && localNodeOnline && nodeState" type="button" class="at-pill" @click="desktopNode.showBrowser">
          <i :class="{ 'is-live': nodeState.browsing }"></i>{{ nodeState.browsing ? "看它操作" : "AI 浏览器" }}
        </button>
        <span v-if="current && (isActive(current.status) || !lastAnswerKey)" class="at-usage" :title="usageTitle(current)">
          {{ usageText(current) }}
        </span>
        <button v-if="!docked" type="button" class="at-icon-btn" aria-label="回到对话" title="回到对话" @click="emit('close')"><SjIcon name="ask" /></button>
      </header>

      <p v-if="loadError" class="at-stage at-plain" role="alert">{{ loadError }}<button type="button" class="at-link-btn" @click="reload">重试</button></p>
      <p v-else-if="!options" class="at-stage at-plain">正在读取…</p>
      <p v-else-if="!options.enabled" class="at-stage at-plain">任务功能暂未对你的账号开放。</p>

      <template v-else>
        <!-- ---------------------------------------------------------- 新任务 -->
        <p v-if="!current && view === 'task'" class="at-stage at-plain">正在读取…</p>
        <div v-else-if="!current" class="at-stage">
          <h3 class="at-hello">交给拾间AI 一件事</h3>
          <p class="at-sub">它在后台一步步做，做完在这里交成果。中途可以关掉页面，也可以随时再补一句。</p>
          <div v-if="options.key || options.platform" class="at-proactive" :class="{ 'is-on': proactive?.enabled }">
            <span class="at-proactive-copy">
              <b>主动找我</b>
              <small v-if="proactive?.enabled">新成绩、考试、电费、借阅有情况随时告诉你；每天 {{ proactive.timeOfDay }} 再把第二天看一遍{{ proactive.lastError ? ` · ${proactive.lastError}` : "" }}</small>
              <small v-else>出了新成绩、明天有考试、电费快没了、书快到期，随时告诉你；每天到点再把第二天看一遍，没事不打扰。随时提醒不花额度，每天那一遍用你的中转站额度。</small>
            </span>
            <label class="at-time"><input v-model="proactiveTime" type="time" aria-label="每天几点" :disabled="busy" @change="changeProactiveTime" /></label>
            <button type="button" class="at-btn" :class="{ 'is-quiet': proactive?.enabled }" :disabled="busy" @click="toggleProactive">{{ proactive?.enabled ? "关闭" : "打开" }}</button>
          </div>
        </div>

        <!-- ------------------------------------------------------------ 对话 -->
        <div v-else ref="threadRef" class="at-thread" aria-live="polite" @scroll.passive="onThreadScroll">
          <div class="at-thread-inner">
            <template v-for="item in items" :key="item.key">
              <div v-if="item.type === 'user'" class="at-msg is-user">
                <div class="at-bubble">{{ item.text }}</div>
              </div>

              <div v-else-if="item.type === 'work'" class="at-work" :class="{ 'is-live': item.live }">
                <details v-if="!item.live && item.tools > 0" class="at-fold">
                  <summary>{{ workSummary(item) }}<SjIcon name="chev" /></summary>
                  <ol class="at-rows">
                    <li v-for="step in item.rows" :key="step.seq" :class="rowClass(step)">
                      <p v-if="step.kind === 'note'">{{ step.label }}</p>
                      <template v-else>
                        <span class="at-row-mark"><SjIcon :name="rowIcon(step)" /></span>
                        <span class="at-row-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
                      </template>
                    </li>
                  </ol>
                </details>
                <template v-else>
                  <details v-if="item.rows.length > LIVE_ROWS" class="at-fold">
                    <summary>前面 {{ item.rows.length - LIVE_ROWS }} 步<SjIcon name="chev" /></summary>
                    <ol class="at-rows">
                      <li v-for="step in item.rows.slice(0, -LIVE_ROWS)" :key="step.seq" :class="rowClass(step)">
                        <p v-if="step.kind === 'note'">{{ step.label }}</p>
                        <template v-else>
                          <span class="at-row-mark"><SjIcon :name="rowIcon(step)" /></span>
                          <span class="at-row-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
                        </template>
                      </li>
                    </ol>
                  </details>
                  <ol class="at-rows">
                    <li v-for="step in item.rows.slice(-LIVE_ROWS)" :key="step.seq" :class="rowClass(step)">
                      <p v-if="step.kind === 'note'">{{ step.label }}</p>
                      <template v-else>
                        <span class="at-row-mark"><i v-if="step.status === 'running'" class="at-spin"></i><SjIcon v-else :name="rowIcon(step)" /></span>
                        <span class="at-row-copy">{{ step.label }}<em v-if="step.detail">{{ step.detail }}</em></span>
                      </template>
                    </li>
                  </ol>
                </template>
              </div>

              <article v-else-if="item.type === 'answer'" class="at-msg is-answer">
                <slot name="result" :text="item.text"></slot>
                <div class="at-msg-tools">
                  <button type="button" :aria-label="copiedKey === item.key ? '已复制' : '复制'" title="复制" @click="copyAnswer(item)"><SjIcon :name="copiedKey === item.key ? 'check' : 'copy'" /></button>
                  <button type="button" aria-label="下载成 Markdown 文件" title="下载" @click="downloadAnswer(item)"><SjIcon name="down" /></button>
                  <span class="at-msg-meta" :title="item.key === lastAnswerKey && !isActive(current.status) ? usageTitle(current) : undefined">AI 生成<template v-if="item.key === lastAnswerKey && !isActive(current.status)"> · {{ usageText(current) }}</template></span>
                </div>
              </article>

              <p v-else class="at-line">{{ item.text }}</p>
            </template>

            <div v-if="current.artifacts.length" class="at-files">
              <span>已存到电脑的工作文件夹</span>
              <ul>
                <li v-for="file in current.artifacts" :key="file.name"><SjIcon name="down" /><b>{{ file.name }}</b><small>{{ formatBytes(file.bytes) }}</small></li>
              </ul>
              <button v-if="localNodeOnline" type="button" class="at-link-btn" @click="desktopNode.openWorkspace">打开文件夹</button>
            </div>

            <!-- 正在做 -->
            <p v-if="isActive(current.status)" class="at-live">
              <i class="at-pulse"></i>
              <span>{{ liveText }}</span>
              <time>{{ elapsedText }}</time>
            </p>

            <!-- 停下来等你 -->
            <div v-else-if="current.status === 'paused'" class="at-card">
              <b>{{ statusText(current) }}</b>
              <p v-if="current.message">{{ current.message }}</p>
              <div class="at-card-actions">
                <template v-if="current.pauseReason === 'key'">
                  <button type="button" class="at-btn" @click="openSettings">更换密钥</button>
                  <button type="button" class="at-btn is-quiet" :disabled="busy" @click="resume()">接着做</button>
                </template>
                <template v-else-if="current.pauseReason === 'balance'">
                  <a class="at-btn" :href="options.relay.topupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.topupUrl)">去充值<SjIcon name="out" /></a>
                  <button type="button" class="at-btn is-quiet" :disabled="busy" @click="resume()">充好了，接着做</button>
                </template>
                <template v-else-if="current.pauseReason === 'node'">
                  <button v-if="nodeState && !nodeState.enabled" type="button" class="at-btn" :disabled="nodeEnabling" @click="enableNode">{{ nodeEnabling ? "等你确认…" : "开启这台电脑的节点" }}</button>
                  <button v-else-if="nodeState && !localNodeConnecting" type="button" class="at-btn" @click="desktopNode.openSettings">去设置</button>
                  <span class="at-card-note">{{ nodeState && localNodeConnecting ? "正在连接这台电脑，连上后自动接着做" : "电脑连上后会自动接着做" }}</span>
                  <button type="button" class="at-btn is-quiet" :disabled="busy" @click="resume()">不等了，先做能做的</button>
                </template>
                <template v-else>
                  <span v-if="current.pauseReason === 'model'" class="at-card-note">在下面换一个模型再接着做</span>
                  <button type="button" class="at-btn" :disabled="busy" @click="resume()">接着做</button>
                </template>
              </div>
            </div>

            <div v-else-if="current.status === 'failed'" class="at-card">
              <b>没做成</b>
              <p>{{ current.message || "任务出错中断了。" }}</p>
              <div class="at-card-actions"><button type="button" class="at-btn" @click="openNew(current.goal)">用同样的要求再开一个</button></div>
            </div>

            <!-- 排着还没交给它的话 -->
            <div v-for="item in queuedItems" :key="item.key" class="at-msg is-user is-queued">
              <div class="at-bubble">{{ item.text }}</div>
              <small>{{ isActive(current.status) ? "排队中，它做完这一步就会看到" : "还没交给它，接着做时一起带上" }}</small>
            </div>
          </div>
        </div>

        <!-- ---------------------------------------------------------- 输入区 -->
        <div class="at-dock">
          <button v-if="current && awayFromEnd" type="button" class="at-to-end" aria-label="回到最新" title="回到最新" @click="scrollToEnd(true)"><SjIcon name="chevdown" /></button>

          <details v-if="current && plan.length && (isActive(current.status) || current.status === 'paused')" class="at-plan" :open="planOpen" @toggle="planOpen = ($event.target as HTMLDetailsElement).open">
            <summary>
              <SjIcon name="task" />
              <span>计划</span>
              <b>{{ planDone }}/{{ plan.length }}</b>
              <em v-if="!planOpen && planCurrent">{{ planCurrent }}</em>
              <SjIcon name="chev" />
            </summary>
            <ol>
              <li v-for="(entry, index) in plan" :key="index" :class="`is-${entry.state}`"><i><SjIcon v-if="entry.state === 'done'" name="check" /></i><span>{{ entry.text }}</span></li>
            </ol>
          </details>

          <div v-if="!sourceReady && !current" class="at-setup-hint">
            <span>任务用你自己在{{ options.relay.name }}的额度调用模型，先把密钥接上。</span>
            <button type="button" class="at-btn" @click="openSettings">去接上</button>
          </div>

          <form class="at-composer" :class="{ 'is-disabled': composerDisabled }" @submit.prevent="submit" @click="focusComposer">
            <textarea
              ref="inputRef"
              v-model="draft"
              rows="1"
              maxlength="2000"
              enterkeyhint="send"
              :placeholder="placeholder"
              :disabled="composerDisabled"
              aria-label="给拾间AI 的任务"
              @input="resizeInput"
              @keydown="onInputKeydown"
            ></textarea>
            <div class="at-composer-row" @click.stop>
              <!-- 用谁的额度（管理员才有站内线路） -->
              <div v-if="!current && options.platform" class="at-chipwrap">
                <button type="button" class="at-chip" :aria-expanded="menu === 'source'" @click="toggleMenu('source')"><span>{{ keySource === "platform" ? "站内线路" : `我的${options.relay.name}密钥` }}</span><SjIcon name="chevdown" /></button>
                <div v-if="menu === 'source'" class="at-pop" role="menu">
                  <button type="button" role="menuitemradio" :aria-checked="keySource === 'own'" @click="pickSource('own')"><span><b>我的{{ options.relay.name }}密钥</b><small>{{ options.key ? options.key.hint : "还没有填" }}</small></span><SjIcon v-if="keySource === 'own'" name="check" /></button>
                  <button type="button" role="menuitemradio" :aria-checked="keySource === 'platform'" @click="pickSource('platform')"><span><b>站内线路</b><small>仅管理员 · {{ options.platform.model }}</small></span><SjIcon v-if="keySource === 'platform'" name="check" /></button>
                </div>
              </div>

              <!-- 模型 -->
              <div v-if="showModelChip" class="at-chipwrap">
                <button type="button" class="at-chip" :aria-expanded="menu === 'model'" :disabled="modelLocked" :title="modelLocked ? '任务进行中不能换模型' : '换模型'" @click="toggleMenu('model')"><span>{{ shownModel || "选模型" }}</span><SjIcon v-if="!modelLocked" name="chevdown" /></button>
                <div v-if="menu === 'model'" class="at-pop is-wide" :class="{ 'is-tight': modelPopTight }" role="menu">
                  <label v-if="models.length > 8" class="at-pop-search"><SjIcon name="search" /><input v-model="modelQuery" type="search" placeholder="搜索模型" aria-label="搜索模型" /></label>
                  <p v-if="modelPriceLegend && modelGroups.length" class="at-pop-cap">{{ modelPriceLegend }}</p>
                  <div ref="modelListRef" class="at-pop-list">
                    <template v-for="group in modelGroups" :key="group.name">
                      <p v-if="group.name" class="at-pop-group">{{ group.name }}</p>
                      <button v-for="id in group.models" :key="id" type="button" class="at-pop-model" role="menuitemradio" :aria-checked="id === shownModel" :title="id" @click="pickModel(id)">
                        <b>{{ id }}</b>
                        <small v-if="modelPrice(id)">{{ modelPrice(id) }}</small>
                        <i><SjIcon v-if="id === shownModel" name="check" /></i>
                      </button>
                    </template>
                    <p v-if="!modelGroups.length" class="at-pop-note">{{ modelsLoading ? "正在读取…" : modelsMessage || "没有找到" }}</p>
                  </div>
                  <p v-if="modelsMessage && modelGroups.length" class="at-pop-note is-warn">{{ modelsMessage }}</p>
                  <p v-else-if="modelPriceNote" class="at-pop-note is-model"><b>{{ modelPriceNote.head }}</b><span :title="modelPopTight ? modelPriceNote.rest : undefined">{{ modelPriceNote.rest }}</span></p>
                  <button type="button" class="at-pop-foot" :disabled="modelsLoading" @click="loadModels(true)"><SjIcon name="repeat" />{{ modelsLoading ? "正在读取…" : "重新读取模型列表" }}</button>
                </div>
              </div>

              <!-- 定时（只在新任务时） -->
              <div v-if="!current" class="at-chipwrap">
                <button type="button" class="at-chip" :class="{ 'is-on': repeat }" :aria-expanded="menu === 'repeat'" @click="toggleMenu('repeat')"><SjIcon name="history" /><span :class="{ 'at-chip-long': !repeat }">{{ repeat ? repeatLabel : "定时" }}</span></button>
                <div v-if="menu === 'repeat'" class="at-pop is-form">
                  <label class="at-check"><input v-model="repeat" type="checkbox" /><span>定时重复做</span></label>
                  <template v-if="repeat">
                    <div class="at-seg" role="radiogroup" aria-label="多久一次">
                      <button type="button" role="radio" :aria-checked="repeatKind === 'daily'" :class="{ 'is-on': repeatKind === 'daily' }" @click="repeatKind = 'daily'">每天</button>
                      <button type="button" role="radio" :aria-checked="repeatKind === 'weekly'" :class="{ 'is-on': repeatKind === 'weekly' }" @click="repeatKind = 'weekly'">每周几</button>
                    </div>
                    <div v-if="repeatKind === 'weekly'" class="at-days" role="group" aria-label="每周哪几天">
                      <button v-for="(name, index) in weekdayNames" :key="name" type="button" :aria-pressed="repeatDays.includes(index + 1)" :class="{ 'is-on': repeatDays.includes(index + 1) }" @click="toggleDay(index + 1)">{{ name }}</button>
                    </div>
                    <label class="at-time"><span>几点开始（北京时间）</span><input v-model="repeatTime" type="time" required /></label>
                  </template>
                  <p class="at-pop-note">到点自动开一个任务，做完发站内通知。那时电脑没开的话，要用电脑的步骤会等电脑上线再做。</p>
                </div>
              </div>

              <!-- 这台电脑（只在开新任务时；做着的任务要用电脑会在上面单独提示） -->
              <div v-if="!current" class="at-chipwrap">
                <button type="button" class="at-chip" :aria-expanded="menu === 'node'" @click="toggleMenu('node')"><i class="at-led" :class="options.node.online ? 'is-ok' : localNodeConnecting ? 'is-warn' : 'is-off'"></i><span class="at-chip-long">{{ options.node.online ? (nodeFullAccess ? "电脑 · 完全权限" : "电脑已连接") : localNodeConnecting ? "正在连接电脑" : "电脑未连接" }}</span><SjIcon name="device" class="at-chip-ico" /></button>
                <div v-if="menu === 'node'" class="at-pop is-form">
                  <template v-if="options.node.online">
                    <p class="at-pop-text"><b>{{ options.node.deviceName || "这台电脑" }}</b>{{ nodeAbilities }}</p>
                    <div v-if="localNodeOnline" class="at-pop-actions">
                      <button type="button" class="at-btn is-quiet" @click="desktopNode.showBrowser">打开 AI 浏览器</button>
                      <button type="button" class="at-btn is-quiet" @click="desktopNode.openWorkspace">打开工作文件夹</button>
                    </div>
                    <div class="at-pop-rule"></div>
                    <template v-if="nodeFullAccess">
                      <p class="at-pop-text"><b>完全权限已开启</b>任务可以在这台电脑上运行命令，读写任何你能打开的文件。</p>
                      <div v-if="localNodeOnline" class="at-pop-actions"><button type="button" class="at-btn is-quiet" @click="desktopNode.openSettings">去关闭</button></div>
                    </template>
                    <template v-else-if="nodeFullAccessAvailable">
                      <p class="at-pop-text"><b>完全权限没开</b>现在任务只能用 AI 浏览器和工作文件夹。开启后可以运行命令、装依赖、跑脚本，读写别处的文件。</p>
                      <div v-if="localNodeOnline && desktopNode.canEnableFullAccess" class="at-pop-actions"><button type="button" class="at-btn" :disabled="nodeEnabling || fullAccessSyncing" @click="enableFullAccess">{{ nodeEnabling ? "等你确认…" : fullAccessSyncing ? "正在开启…" : "开启完全权限" }}</button></div>
                      <p v-else class="at-pop-note">在那台电脑的桌面端“工具 → 拾间节点”里打开。</p>
                    </template>
                    <p v-else class="at-pop-note">桌面端更新到新版后，可以给任务开“完全权限”：运行命令、读写任意位置的文件。</p>
                  </template>
                  <template v-else-if="nodeState && !nodeState.enabled">
                    <p class="at-pop-text">这台电脑还没接上，任务只能用站内数据。开启拾间节点后可以上网查资料、读文档、点页面填表单、把结果存成文件。</p>
                    <div class="at-pop-actions"><button type="button" class="at-btn" :disabled="nodeEnabling" @click="enableNode">{{ nodeEnabling ? "等你确认…" : "开启拾间节点" }}</button></div>
                  </template>
                  <template v-else-if="nodeState && localNodeConnecting && nodeUnseen">
                    <p class="at-pop-text">这台电脑的节点开着，但这个账号下没看到它。确认桌面端登录的是同一个账号。</p>
                    <div class="at-pop-actions"><button type="button" class="at-btn is-quiet" @click="desktopNode.openSettings">去设置</button></div>
                  </template>
                  <p v-else-if="nodeState && localNodeConnecting" class="at-pop-text">正在连接这台电脑…</p>
                  <template v-else-if="nodeState">
                    <p class="at-pop-text">{{ nodeState.message || "这台电脑没连上" }}，任务只能用站内数据。</p>
                    <div class="at-pop-actions"><button type="button" class="at-btn is-quiet" @click="desktopNode.openSettings">去设置</button></div>
                  </template>
                  <p v-else class="at-pop-text">电脑没有连接，任务只能用站内数据。要上网查资料、读文档、存文件，在电脑上打开桌面客户端，进“工具 → 拾间节点”开启。</p>
                </div>
              </div>

              <span class="at-gap"></span>
              <button v-if="current && isActive(current.status)" type="button" class="at-send is-stop" aria-label="停止" title="停止" :disabled="stopping" @click="stopCurrent"><SjIcon name="stop" /></button>
              <button v-if="!current || !isActive(current.status) || draft.trim()" type="submit" class="at-send" :aria-label="sendLabel" :title="sendLabel" :disabled="!canSend"><SjIcon name="up" /></button>
            </div>
          </form>

          <p v-if="!current && limitNote" class="at-footnote is-note">{{ limitNote }}</p>
        </div>

        <div v-if="!current" class="at-examples">
          <button v-for="example in examples" :key="example" type="button" @click="useExample(example)">{{ example }}</button>
        </div>
        <div v-if="!current" class="at-fill"></div>
      </template>
    </section>

    <!-- ================================================================ 模型与电脑 -->
    <div v-if="settingsOpen && options" class="at-sheet-scrim" @click.self="settingsOpen = false">
      <section class="at-sheet" role="dialog" aria-label="模型与密钥">
        <header>
          <h3>{{ options.key ? "模型与密钥" : "先接上模型" }}</h3>
          <button type="button" class="at-icon-btn" aria-label="关闭" @click="settingsOpen = false"><SjIcon name="x" /></button>
        </header>
        <div class="at-sheet-body">
          <p class="at-sheet-lead">任务用你自己在{{ options.relay.name }}的额度调用模型：用了多少 token 就由{{ options.relay.name }}扣多少，钱不经过拾间，拾间也不另外收。</p>

          <div v-if="options.key" class="at-keycard">
            <div>
              <b>{{ options.relay.name }}密钥 {{ options.key.hint }}</b>
              <small v-if="keyStatusText || keyExpiryText">{{ keyStatusText }}<template v-if="keyStatusText && keyExpiryText"> · </template><em :class="{ 'is-warn': keyExpiringSoon }">{{ keyExpiryText }}</em></small>
            </div>
            <span class="at-keycard-links">
              <a :href="options.relay.topupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.topupUrl)">充值<SjIcon name="out" /></a>
              <a :href="options.relay.keyUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.keyUrl)">管理密钥<SjIcon name="out" /></a>
            </span>
            <p v-if="walletHidden">想在这里看到钱包余额：在{{ options.relay.name }}编辑这把密钥，打开“允许查询用户额度”。</p>
          </div>

          <ol v-else class="at-steps">
            <li>
              <b>注册{{ options.relay.name }}</b>
              <span>已经有账号的跳过这一步。</span>
              <a class="at-btn is-quiet" :href="options.relay.signupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.signupUrl)">去注册<SjIcon name="out" /></a>
            </li>
            <li>
              <b>充值，再建一个密钥</b>
              <span>充多少用多少。密钥在“令牌”页里新建，建好后复制“sk-”开头的那一串。</span>
              <span class="at-steps-links">
                <a class="at-btn is-quiet" :href="options.relay.topupUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.topupUrl)">去充值<SjIcon name="out" /></a>
                <a class="at-btn is-quiet" :href="options.relay.keyUrl" target="_blank" rel="noopener" @click="openOutside($event, options.relay.keyUrl)">建密钥<SjIcon name="out" /></a>
              </span>
            </li>
            <li><b>把密钥贴到下面</b></li>
          </ol>
          <p v-if="outsideNote" class="at-sheet-fine">{{ outsideNote }}</p>

          <form class="at-keyform" @submit.prevent="saveKey">
            <label for="at-key-input">{{ options.key ? "换一个密钥" : "密钥" }}</label>
            <div>
              <input id="at-key-input" ref="keyRef" v-model="keyInput" type="password" autocomplete="off" spellcheck="false" placeholder="sk-…" />
              <button type="submit" class="at-btn" :disabled="busy || keyInput.trim().length < 16">{{ busy ? "正在检查…" : "保存" }}</button>
            </div>
          </form>
          <p class="at-sheet-fine">保存前会用它向{{ options.relay.name }}要一次模型列表，确认能用。密钥加密存在拾间，只在替你跑任务、读取模型和余额时使用，页面上只显示首尾几位，随时可以删掉。</p>
          <button v-if="options.key" type="button" class="at-link-btn is-danger" :disabled="busy" @click="removeKey">删除已保存的密钥</button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  agentTaskApi,
  followAgentTask,
  formatTokens,
  type AgentTask,
  type AgentTaskBalance,
  type AgentTaskKeySource,
  type AgentTaskModelDetail,
  type AgentTaskOptions,
  type AgentTaskSchedule,
  type AgentTaskStep,
} from "@/api/agentTask";
import { getDesktopBridge } from "@/utils/clientInfo";
import { useDesktopNode } from "@/utils/desktopNode";
import { groupModels } from "@/utils/agentTaskModels";
import SjIcon from "./SjIcon.vue";

const props = defineProps<{
  /** 从通知点进来：直接打开这个任务。 */
  initialTaskId?: string;
  /** 宽屏：侧栏一直在；窄屏侧栏是抽屉。 */
  docked?: boolean;
}>();

const emit = defineEmits<{
  (event: "close"): void;
  /** 进行中的任务数变了，页面上的入口据此显示提示。 */
  (event: "active", count: number): void;
}>();

type PlanEntry = { text: string; state: "todo" | "doing" | "done" };
type Item =
  | { type: "user"; key: string; text: string; at: string }
  | { type: "work"; key: string; rows: AgentTaskStep[]; tools: number; live: boolean }
  | { type: "answer"; key: string; title: string; text: string }
  | { type: "line"; key: string; text: string };
type Menu = "" | "source" | "model" | "repeat" | "node";

/** 正在做的那一段最多露出几行，再早的折起来。 */
const LIVE_ROWS = 8;
const quiet = { suppressErrorMessage: true } as const;
const examples = [
  "查一下近三年口服 PROTAC 递送的综述，整理成带出处的要点，存成文件",
  "对照我的课表和日程，排一份这两周的期末复习计划",
  "查三家药企的校招岗位和截止时间，做成表格存下来",
];
const weekdayNames = ["一", "二", "三", "四", "五", "六", "日"];

const view = ref<"new" | "task">("new");
const sideOpen = ref(false);
const settingsOpen = ref(false);
const menu = ref<Menu>("");
const options = ref<AgentTaskOptions | null>(null);
const tasks = ref<AgentTask[]>([]);
const schedules = ref<AgentTaskSchedule[]>([]);
/** 普通的定时任务（“主动找我”不占名额）。 */
const plainSchedules = computed(() => schedules.value.filter((item) => !item.proactive));
const proactive = computed(() => schedules.value.find((item) => item.proactive) ?? null);
const proactiveTime = ref("21:30");
watch(proactive, (item) => { if (item) proactiveTime.value = item.timeOfDay; }, { immediate: true });
const current = ref<AgentTask | null>(null);
const steps = ref<AgentTaskStep[]>([]);
const loadError = ref("");
const busy = ref(false);
const stopping = ref(false);
const draft = ref("");
const keySource = ref<AgentTaskKeySource>("own");
const model = ref("");
const models = ref<string[]>([]);
const modelQuery = ref("");
const modelListRef = ref<HTMLElement | null>(null);
/** 弹层上方地方不够：底下那段价钱说明收成一行，把高度让给列表。 */
const modelPopTight = ref(false);
const modelsMessage = ref("");
const modelsLoading = ref(false);
const keyStatus = ref<AgentTaskBalance | null>(null);
const modelDetails = ref<Record<string, AgentTaskModelDetail>>({});
const keyInput = ref("");
const repeat = ref(false);
const repeatKind = ref<"daily" | "weekly">("daily");
const repeatDays = ref<number[]>([1, 2, 3, 4, 5]);
const repeatTime = ref("08:00");
/** 接着做时要换的模型；空着表示不换。 */
const resumeModel = ref("");
const planOpen = ref(true);
const copiedKey = ref("");
const awayFromEnd = ref(false);
const outsideNote = ref("");
const now = ref(Date.now());
const threadRef = ref<HTMLElement | null>(null);
const inputRef = ref<HTMLTextAreaElement | null>(null);
const keyRef = ref<HTMLInputElement | null>(null);

let follow: AbortController | null = null;
let listTimer = 0;
let clockTimer = 0;
let copiedTimer = 0;
let nodeSyncTimer = 0;
/** 做完时还排着话的任务，自动接着做过一次就不再自动。 */
const autoResumed = new Set<string>();

const isActive = (status: string) => status === "queued" || status === "running";

// ------------------------------------------------------------------ 这台电脑
// 页面开在新版桌面端里时，这台电脑的节点状态由桌面端直接给，不用等服务器那边的在线状态。
// 旧版桌面端和普通浏览器里 nodeState 一直是 null。
const nodeUnseen = ref(false);
const desktopNode = useDesktopNode((next, previous) => {
  // 节点刚连上或刚断开：服务器记的在线状态要重新读一次才跟着变
  const online = next.phase === "online";
  if (previous && (previous.phase === "online") === online) return;
  syncNodeOptions(online, 3);
});
const nodeState = desktopNode.state;
const nodeEnabling = desktopNode.enabling;
const localNodeOnline = computed(() => nodeState.value?.phase === "online");
// 桌面端说连上了、服务器还没认到的那一小会儿也算“正在连接”
const localNodeConnecting = computed(() => Boolean(nodeState.value?.enabled) && (nodeState.value?.phase === "connecting" || nodeState.value?.phase === "online"));
// 选项是后读到的（面板刚打开）：那时桌面端早就连上了，不会再有状态变化来触发核对，这里补上
const nodeMismatch = computed(() => Boolean(options.value) && localNodeOnline.value && !options.value?.node.online);
watch(nodeMismatch, (mismatch) => {
  if (mismatch) syncNodeOptions(true, 3);
  else nodeUnseen.value = false;
});

/** 服务器那边认到这台电脑可能比桌面端晚一拍，没对上就隔一会儿再读，最多几次。 */
function syncNodeOptions(online: boolean, attempts: number) {
  window.clearTimeout(nodeSyncTimer);
  if (!options.value || options.value.node.online === online) {
    nodeUnseen.value = false;
    return;
  }
  if (attempts <= 0) {
    // 桌面端说连上了，读了几次服务器都没认到：多半是桌面端登录的不是这个账号
    nodeUnseen.value = online;
    return;
  }
  nodeSyncTimer = window.setTimeout(() => {
    void loadOptions().catch(() => undefined).then(() => {
      if ((nodeState.value?.phase === "online") === online) syncNodeOptions(online, attempts - 1);
    });
  }, attempts === 3 ? 800 : 2500);
}

async function enableNode() {
  await desktopNode.enable();
}

const nodeFullAccess = computed(() => Boolean(options.value?.node.online && options.value.node.features?.includes("system")));
const nodeFullAccessAvailable = computed(() => Boolean(options.value?.node.features?.includes("system.available")));
const fullAccessSyncing = ref(false);

/** 打开完全权限：桌面端确认后节点会断开重连一次，等服务器认到新的本领再收起“正在开启”。 */
async function enableFullAccess() {
  if (!(await desktopNode.enableFullAccess())) return;
  fullAccessSyncing.value = true;
  try {
    for (let attempt = 0; attempt < 6 && !nodeFullAccess.value; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, attempt ? 1500 : 700));
      await loadOptions().catch(() => undefined);
    }
  } finally {
    fullAccessSyncing.value = false;
  }
}

const nodeAbilities = computed(() => {
  const features = options.value?.node.features ?? [];
  const list = ["上网查资料", "存文件"];
  if (features.includes("files.binary")) list.push("读 PDF 和文档");
  if (features.includes("files.download")) list.push("下载");
  if (features.includes("browser.act")) list.push("点击和填写网页");
  const text = `已连接，任务可以${list.join("、")}`;
  if (features.length && !features.includes("files.binary")) return `${text}。桌面端更新后还能读文档、操作网页。`;
  if (features.includes("files.binary") && !features.includes("browser.act")) return `${text}。“允许操作网页”在节点里关着。`;
  return `${text}。`;
});

// ------------------------------------------------------------------ 对话
const queuedSteps = computed(() => steps.value.filter((step) => step.kind === "user" && step.status === "running"));
const queuedItems = computed(() => queuedSteps.value.map((step) => ({ key: `q${step.seq}`, text: step.label })));

/** 最后一份成果：用量和“AI 生成”标在它下面，不再占顶栏和输入框下面的位置。 */
const lastAnswerKey = computed(() => {
  for (let index = items.value.length - 1; index >= 0; index -= 1) {
    const item = items.value[index];
    if (item.type === "answer") return item.key;
  }
  return "";
});

const items = computed<Item[]>(() => {
  const task = current.value;
  if (!task) return [];
  const list: Item[] = [];
  let work: AgentTaskStep[] = [];
  const flush = () => {
    if (!work.length) return;
    list.push({ type: "work", key: `w${work[0].seq}`, rows: work, tools: work.filter((step) => step.kind === "tool").length, live: false });
    work = [];
  };
  let sawUser = false;
  let sawAnswer = false;
  const last = steps.value[steps.value.length - 1];
  for (const step of steps.value) {
    if (step.kind === "plan") continue;
    if (step.kind === "user") {
      // 还排着的放到最后单独画
      if (step.status === "running") continue;
      flush();
      sawUser = true;
      list.push({ type: "user", key: `u${step.seq}`, text: step.label, at: step.at });
      continue;
    }
    if (step.kind === "answer") {
      flush();
      sawAnswer = true;
      list.push({ type: "answer", key: `a${step.seq}`, title: step.label, text: step.detail });
      continue;
    }
    if (step.kind === "system") {
      if (step.label === "开始" || step.label === "完成") continue;
      // 现在正停在这儿的那句，下面的卡片会说
      if (step.status === "blocked") {
        if (step === last && task.status === "paused") continue;
        flush();
        list.push({ type: "line", key: `l${step.seq}`, text: step.label });
        continue;
      }
      if (step.label === "已停止") {
        flush();
        list.push({ type: "line", key: `l${step.seq}`, text: "已停止" });
        continue;
      }
    }
    work.push(step);
  }
  flush();
  // 这次改版之前开的任务没有记对话：拿目标和成果补上
  if (!sawUser) list.unshift({ type: "user", key: "goal", text: task.goal, at: task.createdAt });
  if (!sawAnswer && task.result) list.push({ type: "answer", key: "result", title: task.title, text: task.result });
  const tail = list[list.length - 1];
  if (tail?.type === "work" && isActive(task.status)) tail.live = true;
  return list;
});

const plan = computed<PlanEntry[]>(() => {
  for (let index = steps.value.length - 1; index >= 0; index -= 1) {
    const step = steps.value[index];
    if (step.kind !== "plan") continue;
    try {
      const value = JSON.parse(step.label);
      if (Array.isArray(value)) return value.filter((entry) => entry && typeof entry.text === "string") as PlanEntry[];
    } catch { /* 不是 JSON 就当没有计划 */ }
    return [];
  }
  return [];
});
const planDone = computed(() => plan.value.filter((entry) => entry.state === "done").length);
const planCurrent = computed(() => plan.value.find((entry) => entry.state === "doing")?.text ?? plan.value.find((entry) => entry.state === "todo")?.text ?? "");

function workSummary(item: Extract<Item, { type: "work" }>) {
  const failed = item.rows.filter((step) => step.kind === "tool" && (step.status === "error" || step.status === "blocked")).length;
  return failed ? `做了 ${item.tools} 步，其中 ${failed} 步没成` : `做了 ${item.tools} 步`;
}

function rowClass(step: AgentTaskStep) {
  return [`is-${step.kind}`, `is-${step.status}`];
}

function rowIcon(step: AgentTaskStep) {
  if (step.kind === "system") return "info";
  if (step.status === "error" || step.status === "blocked") return "x";
  const tool = step.tool;
  if (tool === "notify_me") return "up";
  if (tool.startsWith("task_schedule_") || tool === "proactive_set") return "repeat";
  if (tool.startsWith("agenda_")) return "task";
  if (tool === "campus_knowledge_search") return "search";
  if (tool.startsWith("memory_")) return "lib";
  if (tool === "web_search") return "search";
  if (tool.startsWith("web_") || tool === "page_back") return "link";
  if (tool.startsWith("page_")) return "edit";
  if (tool === "doc_read" || tool === "file_read" || tool === "file_list") return "lib";
  if (tool === "file_save" || tool === "file_download") return "down";
  if (tool === "computer_run") return "term";
  if (tool === "computer_read" || tool === "computer_list") return "lib";
  if (tool === "computer_write") return "edit";
  return "check";
}

const liveText = computed(() => {
  const task = current.value;
  if (!task) return "";
  if (task.status === "queued") return "排队中，马上开始";
  const running = [...steps.value].reverse().find((step) => step.kind === "tool" && step.status === "running");
  return running ? "正在做这一步" : "正在想下一步";
});

const turnStartedAt = computed(() => {
  const task = current.value;
  if (!task) return 0;
  const users = items.value.filter((item) => item.type === "user") as Array<Extract<Item, { type: "user" }>>;
  const first = users.length > 1 ? users[users.length - 1].at : task.startedAt ?? task.createdAt;
  const time = new Date(first).getTime();
  return Number.isFinite(time) ? time : 0;
});
const elapsedText = computed(() => {
  if (!turnStartedAt.value) return "";
  const seconds = Math.max(0, Math.floor((now.value - turnStartedAt.value) / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分 ${seconds % 60} 秒`;
  return `${Math.floor(minutes / 60)} 小时 ${minutes % 60} 分`;
});

// ------------------------------------------------------------------ 侧栏
function markClass(task: AgentTask) {
  if (isActive(task.status)) return "is-running";
  if (task.status === "paused") return "is-paused";
  if (task.status === "failed") return "is-failed";
  return "is-idle";
}

const taskGroups = computed(() => {
  const groups: Array<{ label: string; items: AgentTask[] }> = [];
  const add = (label: string, list: AgentTask[]) => { if (list.length) groups.push({ label, items: list }); };
  const waiting = tasks.value.filter((task) => task.status === "paused" && task.pauseReason !== "node");
  const going = tasks.value.filter((task) => isActive(task.status) || (task.status === "paused" && task.pauseReason === "node"));
  const rest = tasks.value.filter((task) => !waiting.includes(task) && !going.includes(task));
  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const today = dayStart.getTime();
  const at = (task: AgentTask) => new Date(task.updatedAt).getTime();
  add("等你处理", waiting);
  add("进行中", going);
  add("今天", rest.filter((task) => at(task) >= today));
  add("昨天", rest.filter((task) => at(task) < today && at(task) >= today - 86_400_000));
  add("更早", rest.filter((task) => at(task) < today - 86_400_000));
  return groups;
});

const footText = computed(() => {
  const value = options.value;
  if (!value) return "";
  if (!value.key) return value.platform ? "站内线路（仅管理员）" : "还没接上，点这里填密钥";
  return keyStatusText.value || `密钥 ${value.key.hint}`;
});

// ------------------------------------------------------------------ 用量和价钱
function formatUsd(value: number) {
  if (value >= 100) return `$${Math.round(value)}`;
  if (value >= 0.01) return `$${value.toFixed(2)}`;
  return value > 0 ? `$${value.toFixed(4)}` : "$0";
}

function formatPrice(value: number) {
  return `$${Number(value.toFixed(value < 1 ? 3 : 2))}`;
}

/** 这次任务花了多少：中转站实际扣的优先，其次按标价估。 */
function costText(task: AgentTask) {
  if (task.keySource !== "own") return "";
  if (task.costUsd && task.costUsd > 0) return `约 ${formatUsd(task.costUsd)}`;
  if (task.listCostUsd && task.listCostUsd > 0) return `标价约 ${formatUsd(task.listCostUsd)}`;
  return "";
}

function usageText(task: AgentTask) {
  const text = `${formatTokens(task.usedTokens)} token`;
  const cost = costText(task);
  return cost ? `${text} · ${cost}` : text;
}

function usageTitle(task: AgentTask) {
  const source = task.keySource === "platform" ? "站内线路" : options.value?.relay.name ?? "中转站";
  const tokens = `${source} · ${task.model}。输入 ${formatTokens(task.inputTokens)}（其中命中缓存 ${formatTokens(task.cachedTokens)}），输出 ${formatTokens(task.outputTokens)}`;
  if (task.keySource !== "own") return tokens;
  const relayName = options.value?.relay.name ?? "中转站";
  if (task.costUsd && task.costUsd > 0) return `${tokens}。花费按${relayName}密钥额度的前后变化算，同一把密钥同时在别处用会算多`;
  if (task.listCostUsd && task.listCostUsd > 0) return `${tokens}。花费按${relayName}的标价估，实际以它按你密钥所在分组扣的为准`;
  return tokens;
}

/** 列表里每个模型后面的价钱（输入 / 输出）：认得出密钥所在分组时按那个分组的倍率折好。 */
function modelPrice(id: string) {
  const detail = modelDetails.value[id];
  const price = detail?.price;
  if (!price) return "";
  const ratio = detail.applied?.ratio ?? 1;
  if (price.input !== null && price.output !== null) return `${formatPrice(price.input * ratio)} / ${formatPrice(price.output * ratio)}`;
  if (price.perRequest !== null) return price.perRequest > 0 ? `${formatPrice(price.perRequest * ratio)} / 次` : "免费";
  return "";
}

/** 价钱那一列是什么：列表上方说一次，每行就不用重复“输入、输出”。 */
const modelPriceLegend = computed(() => {
  const shown = modelGroups.value.flatMap((group) => group.models).map((id) => modelDetails.value[id]).filter((detail) => detail?.price);
  if (!shown.length) return "";
  return shown.some((detail) => detail?.applied) ? "输入 / 输出，美元每百万 token，按你的密钥折算" : "输入 / 输出，美元每百万 token，标价";
});

function appliedGroupText(detail: AgentTaskModelDetail) {
  const applied = detail.applied;
  if (!applied) return "";
  const times = applied.ratio === 1 ? "按标价" : `标价的 ${applied.ratio} 倍`;
  if (applied.source === "key") return `密钥在“${applied.group}”分组，${times}`;
  if (applied.source === "recent") return `这把密钥上次用它走的是“${applied.group}”分组，${times}`;
  const highest = Math.max(...detail.groups.map((group) => group.ratio));
  const other = highest > applied.ratio ? `；不通时换到别的分组，最高 ${highest} 倍` : "";
  return `自动分组，先走“${applied.group}”，${times}${other}`;
}

/** 当前模型的价钱细节：第一句是价钱，后面是怎么算的。 */
const modelPriceNote = computed(() => {
  const detail = modelDetails.value[shownModel.value];
  const price = detail?.price;
  if (!price || !options.value) return null;
  const ratio = detail.applied?.ratio ?? 1;
  const parts: string[] = [];
  if (price.input !== null) parts.push(`输入 ${formatPrice(price.input * ratio)}`);
  if (price.output !== null) parts.push(`输出 ${formatPrice(price.output * ratio)}`);
  if (price.cacheRead !== null) parts.push(`命中缓存 ${formatPrice(price.cacheRead * ratio)}`);
  if (!parts.length && price.perRequest === null) return null;
  const base = parts.length ? parts.join(" · ") : price.perRequest ? `每次请求 ${formatPrice(price.perRequest * ratio)}` : "免费";
  const extra = parts.length && price.perRequest !== null ? ` · 另加每次请求 ${formatPrice(price.perRequest * ratio)}` : "";
  const head = `${shownModel.value}：${base}${extra}`;
  const varies = price.varies ? "长上下文或分时段价格不同" : "";
  const sentence = (list: string[]) => {
    const text = list.filter(Boolean).join("，");
    return text ? `${text}。` : "";
  };
  if (detail.applied) return { head, rest: sentence([varies]) + sentence([appliedGroupText(detail)]) };
  const ratios = [...new Set(detail.groups.map((group) => group.ratio))];
  const ratioText = ratios.length && ratios.some((value) => value !== 1)
    ? `再乘密钥所在分组的倍率（${ratios.length > 1 ? `${ratios[0]}–${ratios[ratios.length - 1]}` : ratios[0]}）`
    : "";
  return { head, rest: sentence([`${options.value.relay.name}标价`, varies, ratioText]) };
});

/** 密钥不限额、又没让查账户余额：这里显示不出钱包里还有多少，告诉用户去哪打开。 */
const walletHidden = computed(() => {
  const status = keyStatus.value;
  return Boolean(status?.unlimited && (status.accountRemainingUsd ?? null) === null);
});

const keyStatusText = computed(() => {
  const status = keyStatus.value;
  if (!status) return "";
  const account = status.accountRemainingUsd ?? null;
  const own = status.keyRemainingUsd ?? null;
  const parts: string[] = [];
  if (status.unlimited) parts.push(account !== null ? `钱包余额约 ${formatUsd(account)}` : "密钥不限额");
  else if (own !== null && account !== null && Math.abs(own - account) >= 0.01) parts.push(`密钥额度剩约 ${formatUsd(own)}`, `钱包余额约 ${formatUsd(account)}`);
  else if (own !== null) parts.push(`密钥额度剩约 ${formatUsd(own)}`);
  else if (status.remainingUsd !== null) parts.push(`余额约 ${formatUsd(status.remainingUsd)}`);
  if (status.modelLimits?.length) parts.push(`只能用 ${status.modelLimits.length} 个模型`);
  return parts.join(" · ");
});

const keyExpiryDays = computed(() => {
  const expiresAt = keyStatus.value?.expiresAt;
  if (!expiresAt) return null;
  const time = new Date(expiresAt).getTime();
  return Number.isFinite(time) ? (time - Date.now()) / 86_400_000 : null;
});
const keyExpiringSoon = computed(() => keyExpiryDays.value !== null && keyExpiryDays.value < 7);
const keyExpiryText = computed(() => {
  const days = keyExpiryDays.value;
  const expiresAt = keyStatus.value?.expiresAt;
  if (days === null || !expiresAt) return "";
  if (days <= 0) return "密钥已到期";
  const date = new Date(expiresAt);
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日到期`;
});

function statusText(task: AgentTask) {
  if (task.status === "queued") return "排队中";
  if (task.status === "running") return "正在做";
  if (task.status === "done") return "做完了";
  if (task.status === "failed") return "没做成";
  if (task.status === "stopped") return "已停止";
  if (task.pauseReason === "limit") return "先停下了";
  if (task.pauseReason === "key") return "密钥用不了，先停下了";
  if (task.pauseReason === "balance") return "余额不够，先停下了";
  if (task.pauseReason === "model") return "模型用不了，先停下了";
  if (task.pauseReason === "node") return "等电脑连上";
  return "先停下了";
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** 下一次什么时候跑：今天 / 明天 / 几月几日，加时间。 */
function formatWhen(iso: string) {
  const date = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000);
  const time = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  if (days === 0) return `今天 ${time}`;
  if (days === 1) return `明天 ${time}`;
  return `${date.getMonth() + 1} 月 ${date.getDate()} 日 ${time}`;
}

// ------------------------------------------------------------------ 输入区
const sourceReady = computed(() => {
  const value = options.value;
  if (!value) return false;
  return keySource.value === "platform" ? Boolean(value.platform) : Boolean(value.key && model.value);
});
const showModelChip = computed(() => {
  const task = current.value;
  if (task) return true;
  return keySource.value === "own" && Boolean(options.value?.key);
});
/** 任务进行中、站内线路的任务：模型换不了。 */
const modelLocked = computed(() => {
  const task = current.value;
  return Boolean(task && (isActive(task.status) || task.keySource !== "own" || task.status === "failed"));
});
const shownModel = computed(() => {
  const task = current.value;
  if (!task) return model.value;
  return modelLocked.value ? task.model : resumeModel.value || task.model;
});
/** 选模型的列表：按厂商分组，同一系列里新版本在前，出图模型不列。 */
const modelGroups = computed(() => groupModels(models.value, modelDetails.value, { selected: shownModel.value, query: modelQuery.value }));
// 搜索时列表长短在变：重新量一次弹层的高度
watch(modelQuery, () => { if (menu.value === "model") void nextTick(settleModelList); });
const repeatLabel = computed(() => {
  const days = repeatKind.value === "daily" ? "每天" : `每周${repeatDays.value.map((day) => weekdayNames[day - 1]).join("")}`;
  return `${days} ${repeatTime.value}`;
});
const composerDisabled = computed(() => current.value?.status === "failed");

const placeholder = computed(() => {
  const task = current.value;
  if (!task) return "把要做的事写清楚：要查什么、整理成什么样、要不要存成文件";
  if (isActive(task.status)) return "再说一句，它做完这一步就会看到";
  if (task.status === "paused") return "可以补一句要求再接着做";
  if (task.status === "failed") return "这个任务没做成";
  return "接着说，让它补充或改一改";
});

const sendLabel = computed(() => {
  const task = current.value;
  if (!task) return repeat.value ? "保存定时任务" : "开始";
  return isActive(task.status) ? "发给它（排队）" : "发送";
});

const limitNote = computed(() => {
  const value = options.value;
  if (!value) return "";
  if (!repeat.value && value.openTasks >= value.maxOpenTasks) return `已有 ${value.openTasks} 个任务在进行，等一个做完再开`;
  if (repeat.value && plainSchedules.value.length >= value.maxSchedules) return `定时任务最多 ${value.maxSchedules} 个`;
  return "";
});

const canSend = computed(() => {
  const value = options.value;
  if (!value?.enabled || busy.value) return false;
  const text = draft.value.trim();
  const task = current.value;
  if (!task) {
    if (view.value !== "new" || text.length < 4 || !sourceReady.value) return false;
    if (repeat.value) return plainSchedules.value.length < value.maxSchedules && /^\d{2}:\d{2}$/u.test(repeatTime.value) && (repeatKind.value === "daily" || repeatDays.value.length > 0);
    return value.openTasks < value.maxOpenTasks;
  }
  if (task.status === "failed") return false;
  if (isActive(task.status)) return text.length > 0;
  return task.status === "paused" ? true : text.length > 0;
});

function toggleMenu(name: Menu) {
  menu.value = menu.value === name ? "" : name;
  if (menu.value === "model") {
    modelQuery.value = "";
    if (!models.value.length) void loadModels();
    void nextTick(settleModelList);
  }
}

/** 弹层朝上开，上面是站点顶栏：地方不够时把列表压矮；压到露不出八行，就先把价钱说明收成一行。 */
async function settleModelList() {
  const list = modelListRef.value;
  if (!list) return;
  list.style.maxHeight = "";
  modelPopTight.value = false;
  await nextTick();
  let over = modelPopOverflow();
  if (over > 0 && list.clientHeight - over < 240) {
    modelPopTight.value = true;
    await nextTick();
    over = modelPopOverflow();
  }
  if (over > 0) list.style.maxHeight = `${Math.max(120, list.clientHeight - over)}px`;
  revealSelectedModel();
}

/** 弹层顶出任务页多少像素；没顶出去是负数。 */
function modelPopOverflow() {
  const list = modelListRef.value;
  const pop = list?.closest<HTMLElement>(".at-pop");
  const root = list?.closest<HTMLElement>(".at");
  if (!pop || !root) return 0;
  // 开场动画还没走完时弹层比最后的位置低 6px，一并留出来
  const limit = Math.max(root.getBoundingClientRect().top, 0) + 14;
  return limit - pop.getBoundingClientRect().top;
}

/** 打开模型列表时把当前选的那个滚到看得见的地方，连同它那一组的组名。 */
function revealSelectedModel() {
  const list = modelListRef.value;
  const row = list?.querySelector<HTMLElement>('[aria-checked="true"]');
  if (!list || !row) return;
  // 列表是定位容器，offsetTop 就是在列表里的位置
  const top = row.offsetTop;
  if (top + row.offsetHeight <= list.clientHeight) return;
  let header: Element | null = row.previousElementSibling;
  while (header && !header.classList.contains("at-pop-group")) header = header.previousElementSibling;
  const headerTop = header instanceof HTMLElement ? header.offsetTop : top;
  list.scrollTop = top - headerTop + row.offsetHeight <= list.clientHeight ? headerTop : top - (list.clientHeight - row.offsetHeight) / 2;
}

function closeMenuOnOutside(event: PointerEvent) {
  if (!menu.value) return;
  const target = event.target as Element | null;
  if (target?.closest?.(".at-chipwrap")) return;
  menu.value = "";
}

function pickSource(value: AgentTaskKeySource) {
  keySource.value = value;
  menu.value = "";
  if (value === "own" && !options.value?.key) openSettings();
}

function pickModel(id: string) {
  if (current.value) resumeModel.value = id;
  else model.value = id;
  menu.value = "";
}

function toggleDay(day: number) {
  repeatDays.value = repeatDays.value.includes(day)
    ? repeatDays.value.filter((item) => item !== day)
    : [...repeatDays.value, day].sort((a, b) => a - b);
}

function focusComposer() {
  inputRef.value?.focus();
}

function resizeInput() {
  const element = inputRef.value;
  if (!element) return;
  element.style.height = "auto";
  element.style.height = `${Math.min(208, Math.max(44, element.scrollHeight))}px`;
}

function onInputKeydown(event: KeyboardEvent) {
  if (event.key !== "Enter" || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  if (canSend.value) void submit();
}

function useExample(example: string) {
  draft.value = example;
  void nextTick(() => { resizeInput(); focusComposer(); });
}

// ------------------------------------------------------------------ 读数据
function reportActive() {
  emit("active", tasks.value.filter((task) => isActive(task.status)).length);
}

function mergeTask(task: AgentTask) {
  const index = tasks.value.findIndex((item) => item.id === task.id);
  // 列表里不放成果正文
  const row = { ...task, result: "" };
  if (index >= 0) tasks.value[index] = row;
  else tasks.value.unshift(row);
  reportActive();
}

async function loadModels(fresh = false) {
  if (!options.value?.key || modelsLoading.value) return;
  modelsLoading.value = true;
  try {
    const result = await agentTaskApi.models(fresh, quiet);
    models.value = result.models;
    modelDetails.value = result.details ?? {};
    modelsMessage.value = result.message;
    // 服务端给的默认和页面上记着的不一样（默认模型换过）：没另选过的就跟着换
    const saved = options.value?.key;
    if (saved && result.model && saved.model !== result.model) {
      if (model.value === saved.model) model.value = result.model;
      saved.model = result.model;
    }
    if (!model.value || (result.models.length && !result.models.includes(model.value))) model.value = result.model;
  } catch {
    modelsMessage.value = "模型列表暂时读不到，稍后再试";
  } finally {
    modelsLoading.value = false;
    // 列表是开着弹层时才读回来的：内容变了，重新量一次高度
    if (menu.value === "model") void nextTick(settleModelList);
  }
}

async function loadBalance() {
  if (!options.value?.key) {
    keyStatus.value = null;
    return;
  }
  keyStatus.value = await agentTaskApi.balance(quiet).catch(() => null);
}

async function loadOptions() {
  const value = await agentTaskApi.options(quiet);
  options.value = value;
  if (!value.key && value.platform) keySource.value = "platform";
  else if (!value.platform) keySource.value = "own";
  if (value.key) {
    if (!model.value) model.value = value.key.model;
    void loadModels();
    void loadBalance();
  } else {
    models.value = [];
    model.value = "";
    keyStatus.value = null;
  }
}

async function loadList() {
  const [list, repeats] = await Promise.all([agentTaskApi.list(quiet), agentTaskApi.schedules(quiet)]);
  tasks.value = list.tasks;
  schedules.value = repeats.schedules;
  reportActive();
}

async function reload() {
  loadError.value = "";
  try {
    await Promise.all([loadOptions(), loadList()]);
  } catch (error) {
    loadError.value = error instanceof Error && error.message ? error.message : "任务读不到，稍后再试";
  }
}

// ------------------------------------------------------------------ 跟着任务
function stopFollow() {
  follow?.abort();
  follow = null;
}

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = window.setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
});

function nearEnd() {
  const thread = threadRef.value;
  return !thread || thread.scrollHeight - thread.scrollTop - thread.clientHeight < 160;
}

function onThreadScroll() {
  awayFromEnd.value = !nearEnd();
}

async function scrollToEnd(force = false) {
  if (!force && !nearEnd()) return;
  await nextTick();
  const thread = threadRef.value;
  if (thread) thread.scrollTop = thread.scrollHeight;
  awayFromEnd.value = false;
}

function putStep(step: AgentTaskStep) {
  const index = steps.value.findIndex((item) => item.seq === step.seq);
  if (index >= 0) steps.value[index] = step;
  else {
    steps.value.push(step);
    // 进度流重连时可能乱序补到前面的，按序号排回去
    if (steps.value.length > 1 && steps.value[steps.value.length - 2].seq > step.seq) steps.value.sort((a, b) => a.seq - b.seq);
  }
}

/** 跟着任务的进展；任务停下后这条流会结束，等电脑重连的那种暂停隔一会儿再看一眼。 */
async function followTask(id: string) {
  stopFollow();
  const controller = new AbortController();
  follow = controller;
  let failures = 0;
  while (!controller.signal.aborted) {
    try {
      await followAgentTask(id, {
        onSnapshot: (detail) => {
          const stick = nearEnd();
          current.value = detail.task;
          steps.value = detail.steps;
          mergeTask(detail.task);
          void scrollToEnd(stick);
        },
        onTask: (task) => {
          const stick = nearEnd();
          current.value = task;
          mergeTask(task);
          if (stick) void scrollToEnd(true);
        },
        onStep: (step) => {
          const stick = nearEnd();
          putStep(step);
          // 任务自己设了、改了、删了定时任务：定时列表跟着变
          if (step.kind === "tool" && step.status === "done" && /^(?:task_schedule_(?:create|update|delete)|proactive_set)$/u.test(step.tool)) {
            void agentTaskApi.schedules(quiet).then((result) => { schedules.value = result.schedules; }).catch(() => undefined);
          }
          if (stick) void scrollToEnd(true);
        },
      }, controller.signal);
      failures = 0;
    } catch (error) {
      if (controller.signal.aborted) return;
      failures += 1;
      if (failures >= 6) {
        loadError.value = error instanceof Error && error.message ? error.message : "任务进度读不到，稍后再试";
        return;
      }
    }
    if (controller.signal.aborted) return;
    const task = current.value;
    if (!task) return;
    if (isActive(task.status)) await wait(Math.min(10_000, 1500 * (failures + 1)), controller.signal);
    else if (task.status === "paused" && task.pauseReason === "node") await wait(8000, controller.signal);
    else return;
  }
}

async function openTask(id: string) {
  view.value = "task";
  sideOpen.value = false;
  menu.value = "";
  current.value = tasks.value.find((task) => task.id === id) ?? null;
  steps.value = [];
  draft.value = "";
  loadError.value = "";
  resumeModel.value = "";
  // 已经停下的任务，计划默认收着
  planOpen.value = !current.value || isActive(current.value.status);
  awayFromEnd.value = false;
  void nextTick(resizeInput);
  void followTask(id);
}

function openNew(prefill?: unknown) {
  stopFollow();
  view.value = "new";
  sideOpen.value = false;
  menu.value = "";
  current.value = null;
  steps.value = [];
  draft.value = typeof prefill === "string" ? prefill : "";
  void loadOptions().catch(() => undefined);
  void nextTick(() => { resizeInput(); focusComposer(); });
}

// ------------------------------------------------------------------ 动作
async function submit() {
  if (!canSend.value) return;
  const task = current.value;
  if (!task) return create();
  const text = draft.value.trim();
  if (!isActive(task.status)) return resume({ message: text });
  busy.value = true;
  try {
    const sent = await agentTaskApi.sendMessage(task.id, text, quiet);
    draft.value = "";
    void nextTick(resizeInput);
    // 进度流通常已经把这一句推过来了；没推到就自己先补上
    if (!steps.value.some((step) => step.seq === sent.seq)) putStep({ seq: sent.seq, kind: "user", tool: "", label: text, status: "running", detail: "", at: new Date().toISOString() });
    void scrollToEnd(true);
  } catch (error) {
    // 刚好做完停下了：改成接着做
    const latest = await agentTaskApi.get(task.id, quiet).catch(() => null);
    if (latest && current.value?.id === task.id) {
      current.value = latest.task;
      steps.value = latest.steps;
      mergeTask(latest.task);
      if (!isActive(latest.task.status) && latest.task.status !== "failed") {
        busy.value = false;
        return resume({ message: text });
      }
    }
    ElMessage.warning(error instanceof Error && error.message ? error.message : "没发出去，稍后再试");
  } finally {
    busy.value = false;
  }
}

async function create() {
  const value = options.value;
  if (!value) return;
  busy.value = true;
  const input = {
    goal: draft.value.trim(),
    tokenLimit: 0,
    keySource: keySource.value,
    ...(keySource.value === "own" && model.value !== value.key?.model ? { model: model.value } : {}),
  };
  try {
    if (repeat.value) {
      const { schedule } = await agentTaskApi.createSchedule({
        ...input,
        kind: repeatKind.value,
        timeOfDay: repeatTime.value,
        weekdays: repeatKind.value === "weekly" ? repeatDays.value : [],
      });
      schedules.value.push(schedule);
      draft.value = "";
      repeat.value = false;
      void nextTick(resizeInput);
      ElMessage.success(`定时任务已保存：${schedule.when}`);
    } else {
      const { task } = await agentTaskApi.create({ ...input, ...(keySource.value === "own" ? { model: model.value } : {}) });
      // 这次选了别的模型：记成默认，下次不用再选
      const saved = value.key;
      if (keySource.value === "own" && saved && saved.model !== model.value) {
        const chosen = model.value;
        void agentTaskApi.setModel(chosen, quiet).then(() => { saved.model = chosen; }).catch(() => undefined);
      }
      value.openTasks += 1;
      mergeTask(task);
      await openTask(task.id);
    }
  } catch {
    // 原因已经由请求层提示过
    void loadOptions().catch(() => undefined);
  } finally {
    busy.value = false;
  }
}

/** 接着做：可以带一句话、换模型。 */
async function resume(extra: { message?: string } = {}) {
  const task = current.value;
  if (!task || busy.value) return;
  const nextModel = task.keySource === "own" && resumeModel.value && resumeModel.value !== task.model ? resumeModel.value : "";
  busy.value = true;
  try {
    const detail = await agentTaskApi.resume(task.id, {
      message: extra.message ?? "",
      // 早先带着上限开的任务，接着做时一并去掉
      ...(task.tokenLimit > 0 ? { tokenLimit: 0 } : {}),
      ...(nextModel ? { model: nextModel } : {}),
    });
    current.value = detail.task;
    steps.value = detail.steps;
    mergeTask(detail.task);
    if (extra.message) draft.value = "";
    resumeModel.value = "";
    planOpen.value = true;
    void nextTick(resizeInput);
    void scrollToEnd(true);
    void followTask(task.id);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function stopCurrent() {
  const task = current.value;
  if (!task || stopping.value) return;
  stopping.value = true;
  try {
    await agentTaskApi.stop(task.id);
    // 正在跑的那一步收尾后状态才会变，进度流会把最终状态推过来；这里兜底再读一次
    window.setTimeout(() => {
      if (current.value?.id === task.id && isActive(current.value.status)) {
        void agentTaskApi.get(task.id, quiet).then((detail) => {
          current.value = detail.task;
          steps.value = detail.steps;
          mergeTask(detail.task);
        }).catch(() => undefined);
      }
    }, 4000);
  } catch {
    // 同上
  } finally {
    stopping.value = false;
  }
}

async function removeTask(task: AgentTask) {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("删掉之后过程和成果都找不回来；已经存到电脑上的文件不受影响。", "删除这个任务", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.remove(task.id);
    tasks.value = tasks.value.filter((item) => item.id !== task.id);
    reportActive();
    if (current.value?.id === task.id) openNew();
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

async function toggleSchedule(item: AgentTaskSchedule) {
  if (busy.value) return;
  busy.value = true;
  try {
    const { schedule } = await agentTaskApi.updateSchedule(item.id, { enabled: !item.enabled });
    schedules.value = schedules.value.map((entry) => (entry.id === schedule.id ? schedule : entry));
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

function putSchedule(schedule: AgentTaskSchedule) {
  const index = schedules.value.findIndex((entry) => entry.id === schedule.id);
  if (index >= 0) schedules.value[index] = schedule;
  else schedules.value.push(schedule);
}

async function setProactive(enabled: boolean, timeOfDay?: string) {
  const value = options.value;
  if (busy.value || !value) return;
  busy.value = true;
  try {
    const { schedule } = await agentTaskApi.setProactive({
      enabled,
      ...(timeOfDay ? { timeOfDay } : {}),
      keySource: keySource.value,
      ...(keySource.value === "own" && model.value !== value.key?.model ? { model: model.value } : {}),
    });
    if (schedule) putSchedule(schedule);
    if (enabled && schedule) ElMessage.success(`已打开：每天 ${schedule.timeOfDay} 帮你看一眼，有要紧的才发你`);
  } catch {
    // 原因已经由请求层提示过
  } finally {
    busy.value = false;
  }
}

function toggleProactive() {
  void setProactive(!proactive.value?.enabled, proactiveTime.value || undefined);
}

function changeProactiveTime() {
  if (!/^\d{2}:\d{2}$/u.test(proactiveTime.value)) return;
  // 没打开时只是选个时间，打开时一起带上
  if (proactive.value?.enabled && proactive.value.timeOfDay !== proactiveTime.value) void setProactive(true, proactiveTime.value);
}

async function removeSchedule(item: AgentTaskSchedule) {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("以后不再自动开这个任务；已经做过的任务和成果都留着。", "删除这个定时任务", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.removeSchedule(item.id);
    schedules.value = schedules.value.filter((entry) => entry.id !== item.id);
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

// ------------------------------------------------------------------ 密钥
function openSettings() {
  sideOpen.value = false;
  menu.value = "";
  keyInput.value = "";
  outsideNote.value = "";
  settingsOpen.value = true;
  void loadBalance();
  if (!options.value?.key) void nextTick(() => keyRef.value?.focus());
}

/**
 * 去中转站的链接（注册、充值、建密钥）。在桌面客户端里交给系统浏览器开：
 * 那边有用户自己的登录状态和密码管理器，中转站的人机验证也只在正常浏览器里过得去。
 */
function openOutside(event: Event, url: string) {
  const open = getDesktopBridge()?.openExternalUrl;
  if (typeof open !== "function") return;
  event.preventDefault();
  open(url);
  outsideNote.value = "已经用系统浏览器打开。在那边办完，回到这里接着填。";
}

async function saveKey() {
  if (busy.value || keyInput.value.trim().length < 16) return;
  busy.value = true;
  try {
    const saved = await agentTaskApi.saveKey(keyInput.value.trim());
    keyInput.value = "";
    models.value = saved.models;
    model.value = saved.model;
    modelsMessage.value = "";
    keySource.value = "own";
    await loadOptions();
    ElMessage.success("密钥能用，已经保存");
    settingsOpen.value = false;
  } catch {
    // 原因已经由请求层提示过
  } finally {
    busy.value = false;
  }
}

async function removeKey() {
  if (busy.value) return;
  try {
    await ElMessageBox.confirm("删掉之后，用这个密钥的任务和定时任务都跑不了，直到你再填一个。", "删除已保存的密钥", {
      confirmButtonText: "删除",
      cancelButtonText: "取消",
      type: "warning",
    });
  } catch {
    return;
  }
  busy.value = true;
  try {
    await agentTaskApi.removeKey();
    await loadOptions();
  } catch {
    // 同上
  } finally {
    busy.value = false;
  }
}

// ------------------------------------------------------------------ 成果
async function copyAnswer(item: Extract<Item, { type: "answer" }>) {
  try {
    await navigator.clipboard.writeText(item.text);
    copiedKey.value = item.key;
    window.clearTimeout(copiedTimer);
    copiedTimer = window.setTimeout(() => { copiedKey.value = ""; }, 1800);
  } catch {
    ElMessage.warning("复制没成功，可以手动选中复制");
  }
}

function downloadAnswer(item: Extract<Item, { type: "answer" }>) {
  const title = item.title || current.value?.title || "拾间AI 任务";
  const name = `${title.replace(/[\\/:*?"<>|\s]+/gu, " ").trim().slice(0, 40) || "拾间AI 任务"}.md`;
  const url = URL.createObjectURL(new Blob([item.text], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

watch(() => current.value?.status, (status, previous) => {
  const task = current.value;
  if (!task || !status) return;
  // 做完了：计划收起来，把地方让给成果
  if (previous && isActive(previous) && !isActive(status)) {
    planOpen.value = false;
    void loadOptions().catch(() => undefined);
  }
  // 做完的那一刻还排着话（没赶上交给它）：自动接着做一次
  if (status === "done" && queuedSteps.value.length && !autoResumed.has(task.id)) {
    autoResumed.add(task.id);
    void resume();
  }
});

onMounted(async () => {
  document.addEventListener("pointerdown", closeMenuOnOutside, true);
  clockTimer = window.setInterval(() => {
    if (current.value && isActive(current.value.status)) now.value = Date.now();
  }, 1000);
  await reload();
  if (props.initialTaskId && tasks.value.some((task) => task.id === props.initialTaskId)) {
    void openTask(props.initialTaskId);
  } else {
    // 有正在做或等着处理的就直接打开它，省一步
    const active = tasks.value.find((task) => isActive(task.status)) ?? tasks.value.find((task) => task.status === "paused" && task.pauseReason !== "node");
    if (active) void openTask(active.id);
    else void nextTick(focusComposer);
  }
  listTimer = window.setInterval(() => {
    if (schedules.value.some((item) => item.enabled) || tasks.value.some((task) => isActive(task.status) || (task.status === "paused" && task.pauseReason === "node"))) {
      void loadList().catch(() => undefined);
    }
  }, 10_000);
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", closeMenuOnOutside, true);
  stopFollow();
  window.clearInterval(listTimer);
  window.clearInterval(clockTimer);
  window.clearTimeout(copiedTimer);
  window.clearTimeout(nodeSyncTimer);
});
</script>

<style scoped src="./agentTask.css"></style>

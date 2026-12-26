// Lazy feature chunk: live.
import type { Me, Msg, Presence } from '../app'
const {
  S,
  STATE_WORD,
  Sound,
  api,
  applyAtmo,
  closeMenu,
  closeSheet,
  countDeleted,
  forgetSpark,
  ingest,
  lastInteraction,
  openPeople,
  openPeopleSheet,
  openPerson,
  openPersonId,
  paintWhere,
  rank,
  rebuildStream,
  reconcile,
  refreshCards,
  refreshMembers,
  refreshMoments,
  refreshOrbit,
  renderTyping,
  replaceMessageNode,
  settingsName,
  settingsNote,
  settingsPhone,
  signOut,
  streamHeights,
  streamKey,
  toast,
  updateReceipts,
  writeSnapshot,
} = (window as any).__orbit as typeof import('../app')

class Live {
  private ws: WebSocket | null = null
  private retry = 0
  private timer = 0
  private session = 0
  private active = false
  // Every socket attempt gets a generation: a ticket that lands after a
  // sign-out (or a newer attempt) must not open, reconnect, or patch state.
  private gen = 0
  private syncing = 0
  private ticket: Promise<{ websocketUrl: string; expiresAt: number }> | null = null
  private state: 'here' | 'idle' | 'away' = 'here'
  private wired = false
  ready = false

  start() {
    if (this.active) return
    this.active = true
    void this.open()
    if (this.wired) return
    this.wired = true
    document.addEventListener('visibilitychange', () => {
      this.state = document.hidden ? 'away' : 'here'
      this.pushPresence()
    })
    setInterval(() => {
      if (this.state === 'here' && Date.now() - lastInteraction > 5 * 60 * 1000) {
        this.state = 'idle'
        this.pushPresence()
      }
    }, 30000)
  }

  stop() {
    this.active = false
    this.gen++
    this.retry = 0
    clearTimeout(this.timer)
    clearTimeout(this.session)
    try {
      this.ws?.close()
    } catch {
      /* ignore */
    }
    this.ws = null
    this.ticket = null
    this.ready = false
  }

  /** Tab wake / sleep return: resync or open a fresh socket once. */
  wake(long = false) {
    if (!this.active) {
      this.start()
      return
    }
    if (!long && this.ws && this.ws.readyState === 1 && this.ready) {
      void this.resync()
      return
    }
    this.retry = 0
    clearTimeout(this.timer)
    clearTimeout(this.session)
    this.gen++
    const old = this.ws
    this.ws = null
    this.ready = false
    try {
      old?.close()
    } catch {
      /* ignore */
    }
    void this.open()
  }

  private async open() {
    if (!this.active) return
    const gen = ++this.gen
    try {
      // Wake and online can overlap under a slow link; share one ticket request.
      if (!this.ticket) {
        const p = api<{ websocketUrl: string; expiresAt: number }>('/api/rt/ticket', { method: 'POST' })
        this.ticket = p
        const clear = () => {
          if (this.ticket === p) this.ticket = null
        }
        void p.then(clear, clear)
      }
      const ticket = await this.ticket
      if (!this.active || gen !== this.gen || !ticket) return
      const ws = new WebSocket(ticket.websocketUrl)
      this.ws = ws
      ws.onopen = () => {
        if (gen !== this.gen) return
        this.retry = 0
        S.online = true
        refreshOrbit()
        void this.resync()
      }
      ws.onmessage = (ev) => {
        if (gen !== this.gen) return
        let msg: any
        try {
          msg = JSON.parse(ev.data)
        } catch {
          return
        }
        this.route(msg)
      }
      ws.onclose = () => {
        if (gen !== this.gen) return
        this.ready = false
        S.online = false
        refreshOrbit()
        this.schedule()
      }
      ws.onerror = () => {
        try {
          ws.close()
        } catch {
          /* ignore */
        }
      }

    } catch {
      if (gen !== this.gen) return
      S.online = false
      refreshOrbit()
      this.schedule()
    }
  }

  // Refreshing is a plain close: onclose schedules exactly one reconnect, so a
  // session rollover can never leave two sockets racing.
  private cycle() {
    try {
      this.ws?.close()
    } catch {
      /* ignore */
    }
  }

  private schedule() {
    if (!this.active) return
    clearTimeout(this.timer)
    const wait = Math.min(15000, 400 * Math.pow(1.7, this.retry++)) + Math.random() * 400
    this.timer = window.setTimeout(() => void this.open(), wait)
  }

  private route(msg: any) {
    if (msg.type === 'ready') {
      this.ready = true
      this.pushPresence()
      // The ticket lives 30 s but the socket session does not: refresh from the
      // session lifetime the server sends, or we would reconnect 10x too often.
      clearTimeout(this.session)
      this.session = window.setTimeout(
        () => this.cycle(),
        Math.max(60000, (msg.expiresInMs || 300000) - 25000),
      )
      return
    }
    if (msg.type === 'presence') {
      S.presence.clear()
      for (const member of msg.members || []) {
        const data = member.data || {}
        const prev = S.presence.get(member.userId)
        const next = { state: (data.state || 'here') as Presence['state'], at: Date.now() }
        if (!prev || rank(next.state) > rank(prev.state)) S.presence.set(member.userId, next)
      }
      refreshOrbit()
      return
    }
    if (msg.type === 'presence_update') {
      const member = msg.member
      if (!member) return
      const data = member.data || {}
      S.presence.set(member.userId, { state: (data.state || 'here') as Presence['state'], at: Date.now() })
      refreshOrbit()
      return
    }
    if (msg.type !== 'broadcast') return
    const event = msg.event
    const data = msg.data || {}
    switch (event) {
      case 'msg':
        if (data.message) {
          ingest(data.message)
          if (data.message.memberId !== S.me?.id && !document.hidden) {
            Sound.play(data.message.kind === 'ask' ? 'ask' : 'recv')
          }
        }
        break
      case 'msg.edit': {
        const m = S.messages.find((x) => x.id === data.id)
        if (m) {
          m.body = data.body
          m.editedAt = data.editedAt
          replaceMessageNode(m)
        }
        break
      }
      case 'msg.del': {
        const m = S.messages.find((x) => x.id === data.id)
        if (m) {
          if (!m.deleted) countDeleted(m)
          m.deleted = true
          m.body = null
          m.mediaUrl = null
          forgetSpark(m.id)
          streamHeights.delete(streamKey(m))
          const next = S.messages[S.messages.indexOf(m) + 1]
          if (next) streamHeights.delete(streamKey(next))
          // A delete can remove a day label and change how the next message
          // runs; repaint the window rather than swapping one row.
          rebuildStream()
          if (m.kind === 'spark') refreshCards()
        }
        forgetSpark(data.id)
        if (S.pinned?.id === data.id) {
          S.pinned = null
          refreshCards()
        }
        break
      }
      case 'pin': {
        S.messages.forEach((x) => (x.pinned = x.id === data.id))
        const known = data.id ? S.messages.find((x) => x.id === data.id) || null : null
        S.pinned = known
        rebuildStream()
        refreshCards()
        // The pinned message can be older than the loaded page; the event only
        // carries its id, so fetch the server's current pin for the card.
        if (data.id && !known) {
          const token = S.token
          void api<{ pinned: Msg | null }>('/api/messages?limit=1')
            .then((res) => {
              if (token !== S.token || res.pinned?.id !== data.id) return
              S.pinned = res.pinned
              refreshCards()
            })
            .catch(() => {})
        }
        break
      }
      case 'read': {
        if (data.memberId && data.memberId !== S.me?.id) {
          S.read.set(data.memberId, Number(data.seq) || 0)
          updateReceipts()
        }
        break
      }
      case 'msg.meta': {
        const m = S.messages.find((x) => x.id === data.id)
        if (m) {
          m.meta = data.meta || {}
          replaceMessageNode(m)
        }
        break
      }
      case 'typing': {
        if (msg.userId && msg.userId !== S.me?.id) {
          S.typing.set(msg.userId, Date.now())
          renderTyping()
        }
        break
      }
      case 'member': {
        const updated = data.member as Me | undefined
        if (!updated) {
          void refreshMembers()
          break
        }
        if (data.action === 'remove' || data.action === 'release') {
          if (data.action === 'remove' && updated.id === S.me?.id) {
            signOut()
            toast('Removed from circle.', 5000)
            break
          }
          S.members = S.members.filter((m) => m.id !== updated.id)
          S.presence.delete(updated.id)
          S.read.delete(updated.id)
          S.typing.delete(updated.id)
          if (data.action === 'remove' && data.deleteContent) {
            S.messages = S.messages.filter(
              (m) => m.memberId !== updated.id && !(m.kind === 'ask' && m.meta?.to === updated.id),
            )
            for (const m of S.messages) {
              if (m.meta?.reactions && updated.id in m.meta.reactions) delete m.meta.reactions[updated.id]
            }
            if (S.pinned?.memberId === updated.id || S.pinned?.meta?.to === updated.id) S.pinned = null
          }
          if (openPersonId === updated.id) closeSheet()
          closeMenu()
          rebuildStream()
          refreshOrbit()
          refreshCards()
          paintWhere()
          void reconcile().then(() => {
            if (openPeopleSheet) openPeople(false, true)
          })
          // Removal rotates the realtime room. Reconnect to the new one and
          // resync anything sent during the short handover.
          if (data.action === 'remove') this.cycle()
          break
        }
        if (data.action === 'leave') {
          // The server has already deleted this member's messages. Mirror that
          // here so an open client cannot keep calling or exporting them.
          if (updated.id === S.me?.id) {
            signOut()
            toast('You left the circle.', 4000)
            break
          }
          S.members = S.members.filter((m) => m.id !== updated.id)
          // Their own messages and asks aimed at them both stop being useful
          // (or callable) the moment they leave.
          S.messages = S.messages.filter(
            (m) => m.memberId !== updated.id && !(m.kind === 'ask' && m.meta?.to === updated.id),
          )
          if (S.pinned?.memberId === updated.id || S.pinned?.meta?.to === updated.id) S.pinned = null
          S.presence.delete(updated.id)
          S.read.delete(updated.id)
          S.typing.delete(updated.id)
          if (openPersonId === updated.id || openPeopleSheet) closeSheet()
          closeMenu()
          rebuildStream()
          refreshOrbit()
          refreshCards()
          paintWhere()
          writeSnapshot()
          // Leave rotates the realtime room, so reconnect to the new one.
          this.cycle()
          break
        }
        const i = S.members.findIndex((x) => x.id === updated.id)
        const before = i >= 0 ? S.members[i] : null
        const phoneChanged = (before?.phone ?? null) !== (updated.phone ?? null)
        const nameChanged = (before?.name || '') !== (updated.name || '')
        const noteChanged = (before?.note ?? null) !== (updated.note ?? null)
        // Frames carry no coordinates: keep what we already have and refetch,
        // which applies the "only if you share too" rule on the server.
        if (!updated.place && updated.hasPlace && before && before.place) {
          updated.place = before.place
        }
        if (before) {
          if (before.state !== updated.state && updated.id !== S.me?.id && updated.state) {
            toast(`${updated.name} is ${STATE_WORD[updated.state] || updated.state}`, 2400)
            Sound.play('join')
          }
          S.members[i] = { ...before, ...updated }
        } else {
          S.members.push(updated)
        }
        if (data.action === 'join') S.reserved = S.reserved.filter((r) => r.id !== updated.id)
        if (updated.id === S.me?.id && S.me) {
          S.me.state = updated.state
          S.me.phone = updated.phone ?? null
          S.me.note = updated.note ?? null
          if (updated.name) S.me.name = updated.name
          // Settings is a live view too. Never overwrite a field the person is
          // currently editing, but keep an idle one in step with the server.
          if (settingsPhone && document.activeElement !== settingsPhone) {
            settingsPhone.value = S.me.phone || ''
          }
          if (settingsName && document.activeElement !== settingsName) {
            settingsName.value = S.me.name
          }
          if (settingsNote && document.activeElement !== settingsNote) {
            settingsNote.value = S.me.note || ''
          }
        }
        // Sheets are snapshots. Re-render the one showing this member so an
        // open card cannot keep dialing or exporting a number they just changed.
        if (openPersonId === updated.id) {
          const fresh = S.members.find((m) => m.id === updated.id)
          if (fresh) openPerson(fresh, true)
        } else if (openPeopleSheet && (phoneChanged || nameChanged || noteChanged)) {
          openPeople(false, true)
        }
        if (phoneChanged) closeMenu()
        refreshOrbit()
        paintWhere()
        if (data.action === 'place') void refreshMembers()
        // An ask card shows the asker's wait — repaint them when the target answers.
        for (const m of S.messages) {
          if (m.kind === 'ask' && (m.meta?.to === updated.id || m.memberId === updated.id)) {
            replaceMessageNode(m)
          }
        }
        break
      }
      case 'circle':
        if (S.circle && typeof data.atmo === 'string') {
          S.circle.atmo = data.atmo
          applyAtmo()
          writeSnapshot()
        }
        break
      case 'moments':
        void refreshMoments()
        break
    }
  }

  private async resync() {
    const gen = this.gen
    if (this.syncing === gen) return
    const real = S.messages.filter((m) => m.seq < 1e15)
    const last = real[real.length - 1]
    if (!last || !last.seq) return
    this.syncing = gen
    try {
      const res = await api<{ messages: Msg[]; pinned: Msg | null }>(`/api/messages?after=${last.seq}`)
      if (gen !== this.gen) return
      for (const m of res.messages) ingest(m)
      if (res.pinned?.id !== S.pinned?.id) {
        S.pinned = res.pinned
        refreshCards()
      }
    } catch {
      /* next cycle */
    } finally {
      if (this.syncing === gen) this.syncing = 0
    }
  }

  pushPresence() {
    this.send({ type: 'presence', data: { name: S.me?.name, hue: S.me?.hue, state: this.state } })
  }

  broadcast(event: string, data: Record<string, unknown>) {
    this.send({ type: 'broadcast', event, data })
  }

  private send(value: unknown) {
    if (this.ws && this.ws.readyState === 1) {
      try {
        this.ws.send(JSON.stringify(value))
      } catch {
        /* ignore */
      }
    }
  }
}


const live = new Live()
export { Live, live }

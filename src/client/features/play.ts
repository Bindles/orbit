// Lazy feature chunk: play.
import type { Me, Msg } from '../app'
const {
  DARES,
  ICON,
  S,
  SPARKS,
  avatar,
  celebrate,
  closeSheet,
  el,
  excerpt,
  hint,
  jumpToPaletteMessage,
  memberOf,
  openSheet,
  sendSpark,
  setSheetCleanup,
  setView,
  sparkIndexForToday,
  whenLabel,
} = (window as any).__orbit as typeof import('../app')

/* A small, local playground. Prompt cards are deterministic per circle/day,
   while the spin is deliberately chance. Nothing here needs a second screen
   of settings or a new dependency. */
export function openPlay() {
  if (!S.circle) return
  openSheet((panel) => {
    setView('play')
    panel.append(
      el('h2', {}, 'A little orbit'),
      hint('Sparks, dares, memories.'),
    )

    let cursor = sparkIndexForToday()
    let active = SPARKS[cursor]
    const card = el('div', { class: 'spark-card' })
    const category = el('div', { class: 'spark-cat' })
    const prompt = el('div', { class: 'spark-q' })
    const paintSpark = (animate = false, withEmoji = true) => {
      category.textContent = withEmoji ? `${active.e}  ${active.c}` : active.c
      prompt.textContent = active.p
      if (animate) {
        card.classList.remove('dealt')
        void card.offsetWidth
        card.classList.add('dealt')
      }
    }
    paintSpark(false, false)
    // Emoji font fallback can add a long first paint on some phones. Add the
    // glyph just after the first frame; the text is already visible.
    requestAnimationFrame(() =>
      setTimeout(() => {
        if (panel.isConnected) paintSpark(false, true)
      }, 150),
    )

    const another = el(
      'button',
      {
        class: 'btn small ghost',
        type: 'button',
        onclick: () => {
          cursor = (cursor + 1) % SPARKS.length
          active = SPARKS[cursor]
          paintSpark(true)
        },
      },
      'Another',
    )
    const send = el(
      'button',
      {
        class: 'btn small primary',
        type: 'button',
        onclick: () => {
          celebrate(send)
          closeSheet()
          void sendSpark(active)
        },
      },
      el('span', { class: 'btn-ic', html: ICON.spark }),
      'Send to circle',
    )
    card.append(category, prompt, el('div', { class: 'spark-actions' }, another, send))
    panel.append(card)

    const late = () => {
      if (!panel.isConnected) return
    const real = S.messages.filter((m) => m.seq < 1e15 && !m.deleted && m.kind !== 'system')
    const days = Math.max(1, Math.ceil((Date.now() - S.circle!.createdAt) / 86400000))
    const stats: Array<[string, string]> = [
      ['Together', `${days}d`],
      ['Messages here', String(S.counts?.messages ?? real.length)],
      ['Photos', String(S.counts?.photos ?? real.filter((m) => m.kind === 'photo').length)],
      ['Moments', String(S.moments.length)],
    ]
    panel.append(
      el(
        'div',
        { class: 'play-stats', 'aria-label': 'A snapshot of this orbit' },
        stats.map(([label, value]) => el('div', { class: 'play-stat' }, el('b', {}, value), el('span', {}, label))),
      ),
    )

    const spinSection = el('div', { class: 'play-section' })
    spinSection.append(
      el('div', { class: 'play-kicker' }, 'Spin the orbit'),
      el('p', { class: 'play-copy' }, 'Chance picks the dare.'),
    )
    const cast = el('div', { class: 'spin-cast', 'aria-hidden': 'true' })
    const faces = new Map<string, HTMLElement>()
    for (const m of S.members) {
      const face = el(
        'div',
        { class: 'spin-face', 'data-id': m.id },
        avatar(m.name, m.hue),
        el('span', { class: 'spin-name' }, m.id === S.me?.id ? 'you' : m.name.split(' ')[0]),
      )
      faces.set(m.id, face)
      cast.append(face)
    }
    const result = el('div', { class: 'spin-result', 'aria-live': 'polite' })
    const spinBtn = el(
      'button',
      { class: 'btn small spin-btn', type: 'button' },
      el('span', { class: 'btn-ic', html: ICON.orbit }),
      'Spin',
    )
    spinSection.append(cast, result, spinBtn)
    panel.append(spinSection)

    let spinIv = 0
    let spinTo = 0
    const stopSpin = () => {
      clearInterval(spinIv)
      clearTimeout(spinTo)
    }
    const mark = (id: string) => {
      for (const [memberId, face] of faces) face.classList.toggle('on', memberId === id)
    }
    const finishSpin = (m: Me) => {
      if (!panel.isConnected) return
      mark(m.id)
      spinBtn.disabled = false
      const dare = DARES[Math.floor(Math.random() * DARES.length)]
      result.innerHTML = ''
      result.append(
        el('div', { class: 'spin-kicker' }, `${m.name.split(' ')[0]} is up`),
        el('div', { class: 'spin-dare' }, dare),
      )
      const go = el(
        'button',
        {
          class: 'btn small primary',
          type: 'button',
          onclick: () => {
            celebrate(go)
            closeSheet()
            void sendSpark({ c: 'Dare', e: '🎯', p: dare }, m, `Dare sent to ${m.name.split(' ')[0]}`)
          },
        },
        'Send the dare',
      )
      result.append(go)
    }
    spinBtn.addEventListener('click', () => {
      if (!S.members.length) return
      spinBtn.disabled = true
      result.innerHTML = ''
      const target = S.members[Math.floor(Math.random() * S.members.length)]
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        finishSpin(target)
        return
      }
      stopSpin()
      let n = Math.floor(Math.random() * S.members.length)
      spinIv = window.setInterval(() => {
        if (!panel.isConnected) {
          stopSpin()
          return
        }
        const member = S.members[n++ % S.members.length]
        if (member) mark(member.id)
      }, 70)
      spinTo = window.setTimeout(() => {
        stopSpin()
        finishSpin(target)
      }, 840)
    })

    // Boot sends a handful of random older lines, so Throwback still works in
    // a busy circle whose last 60 messages do not reach back three days.
    const oldById = new Map<string, Msg>()
    const written = (m: Msg) => m.kind === 'text' || m.kind === 'pulse' || m.kind === 'spark'
    for (const m of S.memories) if (!m.deleted && written(m)) oldById.set(m.id, m)
    for (const m of S.messages) {
      if (
        m.seq < 1e15 &&
        !m.deleted &&
        // A throwback should always quote a real line, not a generic “Photo”
        // label or the empty body of an ask.
        written(m) &&
        Date.now() - m.createdAt > 3 * 86400000
      ) {
        oldById.set(m.id, m)
      }
    }
    const old = [...oldById.values()]
    let memory: Msg | null = null
    const memoryBox = el('div', { class: 'memory-box' })
    const memoryBtn = el(
      'button',
      { class: 'btn small', type: 'button' },
      el('span', { class: 'btn-ic', html: ICON.clock }),
      'Find a memory',
    )
    const paintMemory = () => {
      memoryBox.innerHTML = ''
      if (!old.length) {
        memoryBox.append(el('p', { class: 'play-copy' }, 'No history yet.'))
        return
      }
      const choices = old.filter((m) => m.id !== memory?.id)
      memory = choices[Math.floor(Math.random() * choices.length)] || old[0]
      const author = memberOf(memory.memberId)?.name || 'Someone'
      memoryBox.append(
        el('div', { class: 'memory-quote' }, `“${excerpt(memory)}”`),
        el('div', { class: 'memory-meta' }, `${author} · ${whenLabel(memory.createdAt)}`),
      )
      const row = el(
        'div',
        { class: 'memory-actions' },
        el(
          'button',
          {
            class: 'btn small ghost',
            type: 'button',
            onclick: () => {
              const target = memory!
              closeSheet()
              void jumpToPaletteMessage(target)
            },
          },
          'Take me there',
        ),
        el(
          'button',
          {
            class: 'btn small',
            type: 'button',
            onclick: () => {
              const target = memory!
              const quote = excerpt(target)
              closeSheet()
              void sendSpark({
                c: 'Throwback',
                e: '📼',
                p: `“${quote.slice(0, 180)}” — ${memberOf(target.memberId)?.name || 'us'}, ${whenLabel(target.createdAt)}`,
              }, undefined, 'Memory sent back')
            },
          },
          'Send it back',
        ),
      )
      memoryBox.append(row)
    }
    memoryBtn.addEventListener('click', paintMemory)
    const throwback = el(
      'div',
      { class: 'play-section' },
      el('div', { class: 'play-kicker' }, 'Throwback'),
      el('p', { class: 'play-copy' }, 'Revisit a line.'),
      memoryBox,
      memoryBtn,
    )
    panel.append(throwback)

    setSheetCleanup(() => {
      stopSpin()
    })
    }
    requestAnimationFrame(() => setTimeout(late, 200))
  })
}

/* ------------------------------------------------------------------ */
/* install                                                            */
/* ------------------------------------------------------------------ */

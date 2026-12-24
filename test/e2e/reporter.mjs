// Prints one summary line per browser: passed, failed, skipped (with reason), time.
export default class BrowserSummaryReporter {
  constructor() {
    this.stats = new Map()
  }

  browserOf(test) {
    try {
      const project = test.parent?.project?.()
      if (project?.name) return project.name
      if (project?.use?.browserName) return project.use.browserName
    } catch {
      /* fall back to the title path */
    }
    const path = test.titlePath?.() || []
    return path.find((part) => ['chromium', 'firefox', 'webkit'].includes(part)) || 'chromium'
  }

  bucket(test) {
    const name = this.browserOf(test)
    if (!this.stats.has(name)) {
      this.stats.set(name, { passed: 0, failed: 0, skipped: 0, reasons: new Set(), duration: 0 })
    }
    return this.stats.get(name)
  }

  onBegin(_config, suite) {
    for (const test of suite.allTests()) this.bucket(test)
  }

  onTestEnd(test, result) {
    const stat = this.bucket(test)
    stat.duration += result.duration || 0
    if (result.status === 'passed') {
      stat.passed += 1
      return
    }
    if (result.status === 'skipped') {
      stat.skipped += 1
      const annotations = [...(test.annotations || []), ...(result.annotations || [])]
      for (const annotation of annotations) {
        if (annotation.type === 'skip' && annotation.description) stat.reasons.add(annotation.description)
      }
      return
    }
    stat.failed += 1
  }

  onEnd() {
    console.log('\nE2E browser summary:')
    for (const [name, stat] of this.stats) {
      const reason = stat.reasons.size ? ` (${[...stat.reasons].join('; ')})` : ''
      console.log(
        `  ${name}: passed ${stat.passed}, failed ${stat.failed}, skipped ${stat.skipped}${reason}, time ${(stat.duration / 1000).toFixed(1)}s`,
      )
    }
  }
}

import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright'

const baseURL = process.env.BASE_URL || 'http://127.0.0.1:5173'
const executablePath = process.env.BROWSER_PATH || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser'
].find(existsSync)

async function checkWidth(page, screen) {
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth)
  assert.ok(overflow <= 0, `${screen} 横向溢出 ${overflow}px`)
}

async function smoke(browser, viewport) {
  const mobile = viewport.width < 600
  const page = await browser.newPage({ viewport, isMobile: mobile, hasTouch: mobile })
  page.setDefaultTimeout(10_000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const nav = name => page.locator('nav').getByRole('link', { name }).click()
  try {
    await page.goto(baseURL)
    await page.locator('h1', { hasText: '硬件行情' }).waitFor()
    await page.locator('.plot svg path[stroke]').first().waitFor()
    await checkWidth(page, '行情看板')

    await page.locator('.predict').click()
    await page.locator('.forecast-text').waitFor()
    await page.locator('.source select').selectOption('闲鱼')
    assert.equal(await page.locator('.price strong').innerText(),
      await page.locator('tbody tr:first-child .col-闲鱼').innerText())
    await page.locator('.choose').click()
    const search = page.locator('.search-box input')
    await search.fill('9800x3d')
    await search.press('Enter')
    await page.waitForURL('**/#market/r7-9800x3d')
    await page.locator('.choose', { hasText: '9800X3D' }).waitFor()
    const product = await page.locator('.choose').innerText()
    await page.locator('.star').first().click()
    await nav('我的关注')
    await page.locator('h1', { hasText: '我的关注' }).waitFor()
    const saved = page.locator('tbody tr')
    assert.equal(await saved.count(), 1)
    assert.ok((await saved.innerText()).includes(product))
    await checkWidth(page, '我的关注')

    await nav('智能装机')
    const budget = page.locator('#budget')
    const generate = page.getByRole('button', { name: '生成配置单' })
    await budget.waitFor()
    assert.equal(await budget.inputValue(), '6000')
    await page.getByRole('button', { name: '游戏娱乐', pressed: true }).waitFor()
    await generate.click()
    const items = page.locator('.build-item')
    await items.first().waitFor()
    assert.equal(await items.count(), 8)
    const total = Number((await page.locator('.build-total').innerText()).replace(/[¥￥,]/g, ''))
    assert.ok(total > 0 && total <= 6000, `配置金额异常 ¥${total}`)
    const prices = await items.locator('b').allTextContents()
    assert.equal(prices.reduce((sum, price) => sum + Number(price.replace(/[¥￥,]/g, '')), 0), total)
    assert.equal(await items.getByText('闲鱼二手').count(), 0)
    await checkWidth(page, '推荐配置单')

    await budget.fill('1000')
    await generate.click()
    await page.locator('.form-error').waitFor()
    assert.equal(await items.count(), 0)
    await checkWidth(page, '预算不足')
    assert.deepEqual(errors, [])
    console.log(`通过 ${viewport.width}×${viewport.height}，游戏主机 ¥${total}`)
  } finally {
    await page.close()
  }
}

const browser = await chromium.launch({ executablePath })
try {
  await smoke(browser, { width: 1440, height: 900 })
  await smoke(browser, { width: 390, height: 844 })
} finally {
  await browser.close()
}

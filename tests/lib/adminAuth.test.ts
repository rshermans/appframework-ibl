import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAdminToken, isAdminConfigured, verifyAdminPassword, verifyAdminToken } from '@/lib/adminAuth'
import { buildInteractionsCsv, csvCell } from '@/lib/adminExport'

const original = process.env.ADMIN_PASSWORD
beforeEach(() => { process.env.ADMIN_PASSWORD = 'uma-senha-bem-longa' })
afterEach(() => { if (original === undefined) delete process.env.ADMIN_PASSWORD; else process.env.ADMIN_PASSWORD = original })

describe('admin access', () => {
  it('stays closed without a long enough password', () => {
    process.env.ADMIN_PASSWORD = 'curta'
    expect(isAdminConfigured()).toBe(false)
    expect(verifyAdminPassword('curta')).toBe(false)
    delete process.env.ADMIN_PASSWORD
    expect(verifyAdminPassword('')).toBe(false)
  })

  it('accepts only the password and unexpired, untampered sessions', () => {
    expect(verifyAdminPassword('uma-senha-bem-longa')).toBe(true)
    expect(verifyAdminPassword('uma-senha-bem-long')).toBe(false)
    const token = createAdminToken(1000)
    expect(verifyAdminToken(token, 2000)).toBe(true)
    expect(verifyAdminToken(token, 1000 + 9 * 3600 * 1000)).toBe(false)
    expect(verifyAdminToken(`9999999999999.${token.split('.')[1]}`, 2000)).toBe(false)
    process.env.ADMIN_PASSWORD = 'outra-senha-bem-longa'
    expect(verifyAdminToken(token, 2000)).toBe(false)
  })
})

describe('admin CSV', () => {
  it('replaces ids with codes and defuses spreadsheet formulas', () => {
    const row = { createdAt: new Date('2027-01-02T00:00:00Z'), projectId: 'cuid-proj', userId: 'cuid-user', stage: 1, stepId: 's', stepLabel: 'S', mode: null, tokens: 3, userInput: '=HYPERLINK("x")', aiOutput: 'a "b"' }
    const csv = buildInteractionsCsv([row, { ...row, userId: null }])
    expect(csv).toContain('"U001","P001"')
    expect(csv).toContain('"sem_login","P001"')
    expect(csv).not.toContain('cuid-')
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('a "b"')).toBe('"a ""b"""')
  })
})

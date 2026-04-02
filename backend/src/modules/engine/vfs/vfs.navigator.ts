import { Page, BrowserContext } from 'playwright';
import { getSelectors } from './vfs.selectors';
import { fillApplicantForm } from './vfs.formFiller';
import { solveCaptcha } from '@modules/captcha/captcha.service';
import { detectBlockFromPage } from '@modules/proxy/blockDetector';
import { clickWithHover, humanDelay, randomScroll } from '../humanBehavior';
import { isSessionExpired } from '../sessionStore';
import { AppError } from '@middleware/errorHandler';
import { SlotInfo } from '@t/index';
import { resolveDestinationCode } from '@config/vfs-countries';
import { emitToAll } from '@modules/websocket/ws.server';

function emitPageUpdate(sessionId: string, step: string, url: string) {
  emitToAll('BOT_PAGE_UPDATE', { sessionId, step, url, timestamp: new Date().toISOString() });
}

/** Helper to block heavy resources (images, fonts, media) to save data/bandwidth */
async function optimizeDataUsage(page: any) {
  await page.route('**/*', (route: any) => {
    const type = route.request().resourceType();
    if (['image', 'media', 'font'].includes(type)) {
      return route.abort();
    }
    return route.continue();
  });
}

const VFS_BASE = 'https://visa.vfsglobal.com';
const ANGOLA_ORIGIN = 'AGO';

interface BookingProfile {
  fullName: string;
  passportNumber: string;
  dob: string;
  passportExpiry: string | Date;
  nationality: string;
  email: string;
  phone: string;
  vfsEmail: string;
  vfsPassword: string;
}

interface NavigatorOptions {
  sessionId: string;
  sourceCountry?: string; // Origin (e.g. 'GBR', 'AGO')
  destination: string;    // ISO 3166-1 alpha-3 (e.g. 'prt', 'deu')
  centre: string;         // VFS Application Centre ID (e.g. 'london', 'mumbai')
  visaType: string;
  slot: SlotInfo;
  profile: BookingProfile;
  manualOverrideWindowMs?: number;
}

type NavState =
  | 'START'
  | 'LOGIN'
  | 'SELECT_PARAMS'
  | 'SELECT_SLOT'
  | 'FILL_FORM'
  | 'REVIEW'
  | 'SUBMIT'
  | 'DONE';

export async function runBookingFlow(
  context: BrowserContext,
  opts: NavigatorOptions
): Promise<string> {
  const page = await context.newPage();
  await optimizeDataUsage(page);
  const sel = getSelectors();
  let state: NavState = 'START';

  try {
    // ── Navigate to VFS ──────────────────────────────────────────────────────
    state = 'START';
    const sourceCode = opts.sourceCountry || 'GBR'; // Fallback to GBR if missing
    const destCodeUrl = opts.destination.toLowerCase();
    
    // Construct dynamic entry URL: https://visa.vfsglobal.com/gbr/prt/en/entry
    const entryUrl = `${VFS_BASE}/${sourceCode.toLowerCase()}/${destCodeUrl}/en/entry`;
    
    emitPageUpdate(opts.sessionId, 'Navigating to VFS', entryUrl);
    await page.goto(entryUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 45_000,
    });

    await humanDelay(1000, 2000);
    await checkForBlock(page, opts.sessionId);

    // ── Login (skip if session already active) ───────────────────────────────
    state = 'LOGIN';
    if (isSessionExpired(page.url())) {
      emitPageUpdate(opts.sessionId, 'Logging in', page.url());
      await performLogin(page, opts.profile.vfsEmail, opts.profile.vfsPassword, opts.sessionId);
    }

    await humanDelay(500, 1500);
    await randomScroll(page);

    // ── Navigate to appointment booking ──────────────────────────────────────
    state = 'SELECT_PARAMS';
    emitPageUpdate(opts.sessionId, 'Selecting appointment parameters', page.url());
    await clickWithHover(page, sel.bookAppointmentLink);
    await page.waitForLoadState('domcontentloaded');
    await humanDelay(800, 1500);

    // Select origin country
    if (await page.$(sel.countryOfResidenceDropdown)) {
      await page.selectOption(sel.countryOfResidenceDropdown, sourceCode.toUpperCase());
      await humanDelay(300, 700);
    }

    // Select destination — resolve to VFS 3-letter code
    const destCode = resolveDestinationCode(opts.destination).toUpperCase();
    if (await page.$(sel.destinationCountryDropdown)) {
      await page.selectOption(sel.destinationCountryDropdown, destCode);
      await humanDelay(300, 700);
    }

    // Select VFS Application Centre (city) — MANDATORY step
    if (opts.centre && await page.$(sel.vacCentreDropdown)) {
      await page.selectOption(sel.vacCentreDropdown, opts.centre);
      await humanDelay(300, 700);
    }

    // Select visa type
    if (await page.$(sel.visaCategoryDropdown)) {
      await page.selectOption(sel.visaCategoryDropdown, opts.visaType);
      await humanDelay(300, 700);
    }

    await clickWithHover(page, sel.continueButton);
    await page.waitForLoadState('domcontentloaded');
    await humanDelay(500, 1000);

    // ── Select the target slot ────────────────────────────────────────────────
    state = 'SELECT_SLOT';
    emitPageUpdate(opts.sessionId, 'Selecting slot', page.url());
    await selectSlot(page, opts.slot);
    await humanDelay(500, 1000);

    // ── Fill applicant form ──────────────────────────────────────────────────
    state = 'FILL_FORM';
    emitPageUpdate(opts.sessionId, 'Filling applicant form', page.url());
    await fillApplicantForm(page, {
      ...opts.profile,
      passportExpiry: opts.profile.passportExpiry.toString(),
    });

    // ── Manual override window ────────────────────────────────────────────────
    state = 'REVIEW';
    emitPageUpdate(opts.sessionId, 'Reviewing — ready to submit', page.url());
    if (opts.manualOverrideWindowMs && opts.manualOverrideWindowMs > 0) {
      await humanDelay(0, opts.manualOverrideWindowMs);
    }

    // ── Submit ────────────────────────────────────────────────────────────────
    state = 'SUBMIT';
    emitPageUpdate(opts.sessionId, 'Submitting booking', page.url());
    await solveCaptcha(page, opts.sessionId);

    await clickWithHover(page, sel.submitButton);
    await page.waitForLoadState('domcontentloaded');
    await humanDelay(500, 1000);

    // Confirm if a confirm button appears
    if (await page.$(sel.confirmButton)) {
      await clickWithHover(page, sel.confirmButton);
      await page.waitForLoadState('domcontentloaded');
      await humanDelay(500, 1000);
    }

    // ── Extract confirmation ──────────────────────────────────────────────────
    state = 'DONE';
    const confirmationNo = await extractConfirmationNumber(page);
    return confirmationNo;
  } catch (err) {
    throw new AppError(500, `Booking failed at state [${state}]: ${(err as Error).message}`, 'BOOKING_FAILED');
  } finally {
    await page.close();
  }
}

async function performLogin(page: Page, email: string, password: string, sessionId: string) {
  const sel = getSelectors();
  await page.waitForSelector(sel.loginEmail, { timeout: 15_000 });

  await clickWithHover(page, sel.loginEmail);
  await humanDelay(200, 500);

  const { typeText } = await import('../humanBehavior');
  await typeText(page, sel.loginEmail, email);
  await typeText(page, sel.loginPassword, password);

  await solveCaptcha(page, sessionId);
  await humanDelay(300, 700);

  await clickWithHover(page, sel.loginSubmit);
  await page.waitForLoadState('domcontentloaded');
  await humanDelay(1000, 2000);
}

async function selectSlot(page: Page, slot: SlotInfo) {
  const sel = getSelectors();

  // ── Try the exact requested date ──────────────────────────────────────────
  let dateClicked = false;
  if (slot.date) {
    // Try explicit data-date attribute first, then the generic selector
    const exactCell = await page.$(`td[data-date="${slot.date}"]:not(.disabled):not(.unavailable)`);
    if (exactCell) {
      await exactCell.click();
      await humanDelay(400, 800);
      dateClicked = true;
    }
  }

  // ── Fallback: first available date on the calendar ────────────────────────
  if (!dateClicked) {
    const availableCells = await page.$$(
      `td[data-date]:not(.disabled):not(.unavailable):not(.past), ${sel.slotDateCell}`
    );
    if (availableCells.length > 0) {
      await availableCells[0].click();
      await humanDelay(400, 800);
    }
  }

  // Wait for time slots to render after date selection
  await page.waitForTimeout(600);

  // ── Try the exact requested time ──────────────────────────────────────────
  const timeButtons = await page.$$(sel.slotTimeButton);
  let timeClicked = false;

  if (slot.time) {
    for (const btn of timeButtons) {
      const text = await btn.textContent();
      const isDisabled = await btn.getAttribute('disabled');
      if (text?.includes(slot.time) && isDisabled === null) {
        await btn.click();
        await humanDelay(300, 700);
        timeClicked = true;
        break;
      }
    }
  }

  // ── Fallback: first non-disabled time slot ────────────────────────────────
  if (!timeClicked) {
    for (const btn of timeButtons) {
      const isDisabled = await btn.getAttribute('disabled');
      const classList = await btn.getAttribute('class') ?? '';
      const isUnavailable = classList.includes('disabled') || classList.includes('unavailable') || classList.includes('taken');
      if (isDisabled === null && !isUnavailable) {
        await btn.click();
        await humanDelay(300, 700);
        timeClicked = true;
        break;
      }
    }
  }

  if (!timeClicked && timeButtons.length === 0) {
    throw new Error('No available time slots found on page — slot may have been taken');
  }
}

async function extractConfirmationNumber(page: Page): Promise<string> {
  const sel = getSelectors();
  try {
    const el = await page.waitForSelector(sel.confirmationNumber, { timeout: 10_000 });
    const text = await el.textContent();
    return text?.trim() ?? 'UNKNOWN';
  } catch {
    // Try to extract from page text
    const body = await page.evaluate(() => document.body.innerText);
    const match = body.match(/(?:reference|confirmation|booking)[^\w]*([A-Z0-9]{8,20})/i);
    return match?.[1] ?? 'UNKNOWN';
  }
}

async function checkForBlock(page: Page, _sessionId: string) {
  const signal = await detectBlockFromPage(page);
  if (signal) {
    throw new AppError(503, `Blocked: ${signal.type}`, 'IP_BLOCKED');
  }
}

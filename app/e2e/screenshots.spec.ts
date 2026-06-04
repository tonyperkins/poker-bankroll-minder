import { test, expect } from '@playwright/test';

test.describe('App Screenshots', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?test=true');
    // Wait for app to load
    await page.waitForLoadState('networkidle');
    // Wait a bit more for any async data
    await page.waitForTimeout(1000);

    // Populate test data via IndexedDB
    await page.evaluate(async () => {
      const db = (window as any).db;
      if (!db) return;

      const userId = 'test-user-id';
      const generateUUID = () => crypto.randomUUID();

      // Check if data already exists
      const existingVenues = await db.venues.where('userId').equals(userId).count();
      if (existingVenues > 0) return; // Data already populated

      // Add 2 venues
      await db.venues.bulkAdd([
        {
          id: generateUUID(),
          userId,
          name: 'The Bicycle Casino',
          address: '730 Eastern Ave',
          phone: '562-806-7000',
          currency: 'USD',
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: generateUUID(),
          userId,
          name: 'Hollywood Park Casino',
          address: '3883 W Century Blvd',
          phone: '310-330-2800',
          currency: 'USD',
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      // Add 2 game configs
      await db.gameConfigs.bulkAdd([
        {
          id: generateUUID(),
          userId,
          gameFamily: 'holdem',
          bettingStructure: 'no_limit',
          stakes: [1, 2],
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: generateUUID(),
          userId,
          gameFamily: 'holdem',
          bettingStructure: 'no_limit',
          stakes: [2, 5],
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);

      // Get the venue and game config IDs
      const venues = await db.venues.where('userId').equals(userId).toArray();
      const gameConfigs = await db.gameConfigs.where('userId').equals(userId).toArray();

      // Add 5 sessions
      const sessions = [];
      for (let i = 1; i <= 5; i++) {
        const startDate = new Date(2024, 0, i + 1, 18, 0);
        const endDate = new Date(2024, 0, i + 1, 21, 0);
        sessions.push({
          id: generateUUID(),
          userId,
          venueId: venues[0].id,
          gameConfigId: gameConfigs[0].id,
          kind: 'cash',
          buyIns: [{ amount: 100 * i, timestamp: startDate.toISOString() }],
          cashOut: 100 * i + 50,
          startedAt: startDate.toISOString(),
          endedAt: endDate.toISOString(),
          notes: `Test session ${i}`,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
      await db.sessions.bulkAdd(sessions);

      // Add 2 fees
      await db.financialTransactions.bulkAdd([
        {
          id: generateUUID(),
          userId,
          type: 'membership',
          amount: 5000, // $50 in cents
          venueId: venues[0].id,
          occurredAt: '2024-01-15T12:00:00Z',
          notes: 'Test membership',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        {
          id: generateUUID(),
          userId,
          type: 'time_purchase',
          amount: 2000, // $20 in cents
          venueId: venues[0].id,
          occurredAt: '2024-01-16T12:00:00Z',
          notes: 'Test time purchase',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ]);
    });

    // Reload to see the data
    await page.goto('/?test=true');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
  });

  test('Home/Analytics page', async ({ page }) => {
    await page.screenshot({ path: 'screenshots/01-home-analytics.png', fullPage: true });
  });

  test('Sessions page', async ({ page }) => {
    // Navigate to Sessions tab
    await page.getByRole('button', { name: 'Sessions' }).click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/02-sessions.png', fullPage: true });
  });

  test('Fees/Transactions page', async ({ page }) => {
    // Navigate to Fees tab
    await page.getByRole('button', { name: 'Fees' }).click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/03-fees-transactions.png', fullPage: true });
  });

  test('Tools page', async ({ page }) => {
    // Navigate to Tools tab
    await page.getByRole('button', { name: 'Tools' }).click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/04-tools.png', fullPage: true });
  });

  test('Hamburger drawer', async ({ page }) => {
    // Open hamburger drawer - click the menu icon (first SVG in the page)
    await page.locator('svg').first().click();
    await page.waitForTimeout(300); // Wait for animation
    await page.screenshot({ path: 'screenshots/05-hamburger-drawer.png', fullPage: true });
    
    // Close drawer
    await page.keyboard.press('Escape');
  });

  test('Settings page - Venues', async ({ page }) => {
    // Open hamburger drawer
    await page.locator('svg').first().click();
    await page.waitForTimeout(300);
    
    // Click on Venues
    await page.getByText('Venues').click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/06-settings-venues.png', fullPage: true });
  });

  test('Settings page - Game Configs', async ({ page }) => {
    // Open hamburger drawer
    await page.locator('svg').first().click();
    await page.waitForTimeout(300);
    
    // Click on Game Configs
    await page.getByText('Game Configs').click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/07-settings-game-configs.png', fullPage: true });
  });

  test('Settings page - Account', async ({ page }) => {
    // Open hamburger drawer
    await page.locator('svg').first().click();
    await page.waitForTimeout(300);
    
    // Click on Account
    await page.getByText('Account').click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/08-settings-account.png', fullPage: true });
  });

  test('Settings page - Backup', async ({ page }) => {
    // Open hamburger drawer
    await page.locator('svg').first().click();
    await page.waitForTimeout(300);
    
    // Click on Import / Export
    await page.getByText('Import / Export').click();
    await page.waitForLoadState('networkidle');
    await page.screenshot({ path: 'screenshots/09-settings-backup.png', fullPage: true });
  });

  test('FAB menu', async ({ page }) => {
    // Click the FAB button (green button with Plus icon)
    const fabButton = page.locator('button').filter({ has: page.locator('svg') }).and(page.locator('.bg-\\[\\#22C55E\\]'));
    await fabButton.click();
    await page.waitForTimeout(300); // Wait for animation
    await page.screenshot({ path: 'screenshots/10-fab-menu.png', fullPage: true });
    
    // Close FAB by clicking the X button (red button when menu is open)
    await page.locator('button').filter({ has: page.locator('svg') }).and(page.locator('.from-\\[\\#FF416C\\]')).click();
  });

  test('New Session sheet - Active Session', async ({ page }) => {
    // Navigate to Home tab
    await page.getByRole('button', { name: 'Home' }).click();
    await page.waitForLoadState('networkidle');
    
    // Open FAB menu
    const fabButton = page.locator('button').filter({ has: page.locator('svg') }).and(page.locator('.bg-\\[\\#22C55E\\]'));
    await fabButton.click();
    await page.waitForTimeout(500);
    
    // Find the flex container with "New active session" text and click its button sibling
    const fabMenu = page.locator('.fixed.bottom-\\[14px\\].left-1\\/2');
    const labelSpan = fabMenu.locator('span').filter({ hasText: 'New active session' });
    // Get the parent flex container and click the button inside it
    const flexContainer = labelSpan.locator('..');
    await flexContainer.locator('button').click({ force: true });
    await page.waitForTimeout(1000);
    
    // Wait for sheet to appear - look for "New Cash Session" text
    await page.waitForSelector('text=New Cash Session', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/11-new-session-active.png', fullPage: true });
    
    // Close any open overlays
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('New Session sheet - Played Session', async ({ page }) => {
    // Navigate to Home tab
    await page.getByRole('button', { name: 'Home' }).click();
    await page.waitForLoadState('networkidle');
    
    // Open FAB menu
    const fabButton = page.locator('button').filter({ has: page.locator('svg') }).and(page.locator('.bg-\\[\\#22C55E\\]'));
    await fabButton.click();
    await page.waitForTimeout(500);
    
    // Find the flex container with "New played session" text and click its button sibling
    const fabMenu = page.locator('.fixed.bottom-\\[14px\\].left-1\\/2');
    const labelSpan = fabMenu.locator('span').filter({ hasText: 'New played session' });
    const flexContainer = labelSpan.locator('..');
    await flexContainer.locator('button').click({ force: true });
    await page.waitForTimeout(1000);
    
    // Wait for sheet to appear - look for the submit button
    await page.waitForSelector('text=Log Session', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/12-new-session-played.png', fullPage: true });
    
    // Close any open overlays
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Quick Record Fee - Time Purchase', async ({ page }) => {
    // Navigate to Home tab
    await page.getByRole('button', { name: 'Home' }).click();
    await page.waitForLoadState('networkidle');
    
    // Open FAB menu
    const fabButton = page.locator('button').filter({ has: page.locator('svg') }).and(page.locator('.bg-\\[\\#22C55E\\]'));
    await fabButton.click();
    await page.waitForTimeout(500);
    
    // Find the flex container with "Purchase time" text and click its button sibling
    const fabMenu = page.locator('.fixed.bottom-\\[14px\\].left-1\\/2');
    const labelSpan = fabMenu.locator('span').filter({ hasText: 'Purchase time' });
    const flexContainer = labelSpan.locator('..');
    await flexContainer.locator('button').click({ force: true });
    await page.waitForTimeout(1000);
    
    // Wait for modal to appear - look for "Quick Purchase Time" text
    await page.waitForSelector('text=Quick Purchase Time', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/13-quick-fee-time.png', fullPage: true });
    
    // Close any open overlays
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Quick Record Fee - Membership', async ({ page }) => {
    // Navigate to Home tab
    await page.getByRole('button', { name: 'Home' }).click();
    await page.waitForLoadState('networkidle');
    
    // Open FAB menu
    const fabButton = page.locator('button').filter({ has: page.locator('svg') }).and(page.locator('.bg-\\[\\#22C55E\\]'));
    await fabButton.click();
    await page.waitForTimeout(500);
    
    // Find the flex container with "Purchase membership" text and click its button sibling
    const fabMenu = page.locator('.fixed.bottom-\\[14px\\].left-1\\/2');
    const labelSpan = fabMenu.locator('span').filter({ hasText: 'Purchase membership' });
    const flexContainer = labelSpan.locator('..');
    await flexContainer.locator('button').click({ force: true });
    await page.waitForTimeout(1000);
    
    // Wait for modal to appear - look for "Quick Purchase Membership" text
    await page.waitForSelector('text=Quick Purchase Membership', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/14-quick-fee-membership.png', fullPage: true });
    
    // Close any open overlays
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  // Edit session sheet skipped - requires existing session data and click handling needs investigation

  test('Settings - Main Page', async ({ page }) => {
    // Open hamburger menu
    const menuButton = page.locator('button').filter({ has: page.locator('svg.lucide-menu') });
    await menuButton.click();
    await page.waitForTimeout(500);
    
    // Click Settings - use exact match to avoid strict mode violation
    await page.getByText('Settings', { exact: true }).click();
    await page.waitForTimeout(500);
    
    // Wait for settings page to appear
    await page.waitForSelector('text=Settings', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/16-settings-main.png', fullPage: true });
    
    // Close settings
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Settings - Venues Tab', async ({ page }) => {
    // Open hamburger menu
    const menuButton = page.locator('button').filter({ has: page.locator('svg.lucide-menu') });
    await menuButton.click();
    await page.waitForTimeout(500);
    
    // Click Settings - use exact match
    await page.getByText('Settings', { exact: true }).click();
    await page.waitForTimeout(500);
    
    // Click Venues
    await page.getByText('Venues').click();
    await page.waitForTimeout(500);
    
    // Wait for venues tab to appear
    await page.waitForSelector('text=Venues', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/17-settings-venues.png', fullPage: true });
    
    // Close settings
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Settings - Game Configs Tab', async ({ page }) => {
    // Open hamburger menu
    const menuButton = page.locator('button').filter({ has: page.locator('svg.lucide-menu') });
    await menuButton.click();
    await page.waitForTimeout(500);
    
    // Click Settings - use exact match
    await page.getByText('Settings', { exact: true }).click();
    await page.waitForTimeout(500);
    
    // Click Game Configs
    await page.getByText('Game Configs').click();
    await page.waitForTimeout(500);
    
    // Wait for game configs tab to appear
    await page.waitForSelector('text=Game Configs', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/18-settings-games.png', fullPage: true });
    
    // Close settings
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Settings - Account Tab', async ({ page }) => {
    // Open hamburger menu
    const menuButton = page.locator('button').filter({ has: page.locator('svg.lucide-menu') });
    await menuButton.click();
    await page.waitForTimeout(500);
    
    // Click Settings - use exact match
    await page.getByText('Settings', { exact: true }).click();
    await page.waitForTimeout(500);
    
    // Click Account
    await page.getByText('Account').click();
    await page.waitForTimeout(500);
    
    // Wait for account tab to appear
    await page.waitForSelector('text=Account', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/19-settings-account.png', fullPage: true });
    
    // Close settings
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  test('Settings - Backup Tab', async ({ page }) => {
    // Open hamburger menu
    const menuButton = page.locator('button').filter({ has: page.locator('svg.lucide-menu') });
    await menuButton.click();
    await page.waitForTimeout(500);
    
    // Click Settings - use exact match
    await page.getByText('Settings', { exact: true }).click();
    await page.waitForTimeout(500);
    
    // Click Import / Export
    await page.getByText('Import / Export').click();
    await page.waitForTimeout(500);
    
    // Wait for backup tab to appear
    await page.waitForSelector('text=Import / Export', { timeout: 5000 });
    await page.waitForTimeout(1000);
    
    // Take screenshot
    await page.screenshot({ path: 'screenshots/20-settings-backup.png', fullPage: true });
    
    // Close settings
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
  });

  // Add venue/game config dialogs skipped - button selector issues

  test('Analytics Filter Panel', async ({ page }) => {
    // Navigate to Home tab
    await page.getByRole('button', { name: 'Home' }).click();
    await page.waitForLoadState('networkidle');
    
    // Click filter button
    const filterButton = page.getByText('Filter').first();
    if (await filterButton.isVisible()) {
      await filterButton.click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: 'screenshots/15-analytics-filter-panel.png', fullPage: true });
      
      // Close filter
      await page.keyboard.press('Escape');
    }
  });

  test('Sessions Filter Panel', async ({ page }) => {
    // Navigate to Sessions tab
    await page.getByRole('button', { name: 'Sessions' }).click();
    await page.waitForLoadState('networkidle');
    
    // Click filter button
    const filterButton = page.getByText('Filter').first();
    if (await filterButton.isVisible()) {
      await filterButton.click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: 'screenshots/16-sessions-filter-panel.png', fullPage: true });
      
      // Close filter
      await page.keyboard.press('Escape');
    }
  });
});

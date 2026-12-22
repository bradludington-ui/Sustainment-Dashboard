// THE TOOL LIST. This is the only file you edit to add, change or retire a tool.
//
// To add a tool, copy one entry in `tools` below, change its fields, and run `npm run build`.
//
//   id        a short name in lower case, unique (used for "recently opened")
//   name      what the card's heading says
//   full      the full name, under the heading (optional)
//   tagline   one sentence: what the tool is for
//   features  up to four short lines: what is inside (optional)
//   area      one of the `areas` ids below: the section the card sits in
//   status    'live'     -- people use it; the card opens it
//             'dev'      -- being built; the card says so
//             'planned'  -- an idea on the list
//   url       the tool's link in Teams. In Teams: the file's ⋯ menu › Copy link, and paste it here.
//             Leave it '' until there is one: the card says "Link not set" rather than pointing nowhere.
//             Only https:// links are accepted.
//   icon      'apex', 'contract', 'budget', 'chart', 'doc' or 'grid'
//
// Links to other things (trackers, briefings, references, other dashboards) go in catalog.js, not here.
//
// `npm run check` refuses an entry with an unknown area, status or icon, a repeated id, or a link that is not https.

const DASH = {
  title: 'Sustainment Dashboard',
  subtitle: 'Every sustainment tool, one place to start',
  // Every tool is a slim tile in the Tools row on Everything; with two or more (CCaR, from the catalog, makes two) there is a Tools tab.

  areas: [
    { id: 'exec',      name: 'Active-year execution',  blurb: 'This year’s money: the spend plan, obligations and the budget behind them.' },
  ],

  tools: [
    {
      id: 'apex',
      name: 'APEX',
      full: 'Appropriation Planning & Execution',
      tagline: 'The active-year spend plan, drawn from the CCaR pull: every product the SFCB workbook made.',
      features: ['Summary and slide blocks', 'Appropriation and PMO tabs', 'Unobligated requirements', 'Export to Excel'],
      area: 'exec',
      status: 'live',
      url: '',
      icon: 'apex',
    },
  ],

};

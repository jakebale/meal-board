# Meal Board

Dashboard cards for Home Assistant that show today's meals in large text, with the week ahead, appointments and family messages.

## Cards

Every card can be set up from its normal edit form. The YAML below is only an example.

**`custom:meal-board`**: the screen itself. Use it in a Panel view.

```yaml
type: custom:meal-board
meals: calendar.meals
messages: calendar.messages
calendars:
  - calendar.family
  - entity: calendar.person_one
    name: Alex
    color: "#1d5fa8"   # optional
  - entity: calendar.person_two
    name: Jo
labels: [Lunch, Tea]
```

**`custom:meal-editor`**: plan a whole week on one page.

```yaml
type: custom:meal-editor
meals: calendar.meals
labels: [Lunch, Tea]
```

**`custom:family-message`**: send a note to the screen.

```yaml
type: custom:family-message
messages: calendar.messages
```

## Setup

1. Add two Local calendars in Home Assistant: Meals and Messages.
2. In Settings > Marketplace, select **Add from link**, enter this repository and choose **Dashboard** if asked for a type.
3. Install Meal Board, reload the browser and add the cards.

`add-meal.yaml` is an optional script that adds one meal from a form.

## Weather and evenings

In the Meal Board card's edit form you can choose a weather entity, for the place where the screen is. Under Theme, font and size, Evening colours can dim with the sunset or at set times.

## Shopping list

1. Add two Local to-do lists, for example Meal ingredients and Shopping.
2. Choose them in the Meal Editor card's edit form. A Shopping list button appears.

## Dishes

Once an ingredients list is chosen, the Meal Editor has a Dishes button. It lists every main, pudding and extra, so you can rename them, save ingredients, or stop them being suggested. Two items in the ingredients list, `(dish list)` and `(aisle choices)`, hold this. Don't delete them.

## Stock

Add a Local to-do list, for example Meal stock, and choose it in the Meal Editor card's edit form. Counts go down with planned meals, using the ingredients saved for each dish. The shopping list leaves out what you already have.

## Notes in the calendar

The editor writes these lines into the event description, and you can type them yourself:

```
Pudding: Rice pudding
3pm carer: Prepare the sandwiches and put them in the fridge
7pm carer: Serve the rice pudding
7pm carer day before: Take the mince out of the freezer
Bringing: Sam
Not at home
```

## Change log

Add a Local to-do list, for example Meal changes, and choose it in the Meal Editor card's edit form. Changes can be undone from there.

## Alerts

Import these under Settings > Automations & scenes > Blueprints, using each file's GitHub address:

- `blueprints/automation/meal_board/screen_alert.yaml`
- `blueprints/automation/meal_board/gap_reminder.yaml`
- `blueprints/automation/meal_board/cook_reminder.yaml`

The screen alert needs a Date and time helper, chosen in the Meal Board card under Offline alert. The tablet must use its own login that isn't an administrator.

## Moving from a manual copy

If you added `meal-board.js` by hand before, delete its `/local/meal-board.js` entry under Settings > Dashboards > Resources, then delete the file from `www`. If both are listed, the old copy can load first. The version in use is shown at the bottom of the Meal Editor.

## Releasing an update

1. Replace `dist/meal-board.js`.
2. Create a GitHub release with a higher version, such as `1.0.1`.

Home Assistant then offers the update under Settings > Updates.

## Fonts

Both are included in the file, under the SIL Open Font License 1.1 (see `OFL.txt`):

- Standard: Lexend, Copyright 2018 The Lexend Project Authors.
- Easy read: Atkinson Hyperlegible, Copyright 2020 Braille Institute of America, Inc.

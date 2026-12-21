# Alerts

Alerts are what your viewers see on stream when something happens, like a follow, a subscription, a cheer or a raid. You decide what happens for each one, and when.

## Choose what happens for an event

1. Open **Alerts** in the **React** group of the sidebar.
2. Pick the kind of event you want to work on, for example a cheer.
3. You see the **triggers** for that event: each one says what happens, and when.

A trigger reads like a sentence, such as "When someone cheers at least 100 bits". Choose any part of the sentence to change it. Changes save as you make them.

## Steps

Under the sentence are the steps that run when the trigger fires. A step can show an alert on your overlay, say something in chat, wait a moment, or only continue when a condition is true. A trigger might read "Play Confetti alert, Say thanks, and 2 modules".

**Also runs** lists anything your modules add to the same trigger, each with its own switch. If a card has only steps from a module, choose **Add your own steps** to start a trigger of your own with the same conditions.

## Several triggers on one event

Every trigger that matches runs. A cheer of 500 bits runs both "at least 100 bits" and "at least 500 bits". They run one after another from the top of the list, so the alerts they raise queue up in that order.

Choose **New trigger** to add another one at the bottom of the list.

## Pause or delete a trigger

Use the switch on a trigger's card to pause it and turn it back on later. Delete it from the trigger itself, after a quick confirmation. The last step of a trigger can't be removed; delete the trigger instead.

## Test your alerts

Choose **Fire a test alert** on the Alerts page to send a pretend event, so you can see your alerts play on your overlay before you go live. If something didn't play, a history shows you what happened.

# Chat commands

A chat command is a word your viewers type, like `!socials`, that makes woofx3 do something: reply in chat, show an alert, change a scene, or anything else you can build with steps.

## Add a command

1. Open **Commands** in the **React** group of the sidebar.
2. Choose to add a new command.
3. In **Command**, type the word, without the `!`. Anything you type after a space tells woofx3 what to listen for, so `sr {songTitle}` makes `!sr` take a song title.
4. Choose who can use it, how long to wait between uses, and then add your steps.
5. Save it.

## Who can use it

By default, anyone in chat can use a command. You can limit it to a group, like your mods, or to specific people. Open the **Groups** tab to make a group.

## Cooldown

**Cooldown** is how long woofx3 waits before the command works again, so chat can't set it off over and over. Turn a command off from the list without deleting it.

## What a command does

A command runs steps, the same kind of steps your alerts use. A step can read what the chatter typed, so a reply can use their name or the song title they asked for.

## Run a command on a timer

At the bottom of a command, add a schedule to run it every so many minutes. You can pick a schedule you already have or make one there. You can also choose whether it keeps running while you're offline.

## Bring your commands from another tool

If you already use Firebot or Streamer.bot, you can bring your commands, timers, counters and roles over. Open **Backup** in the admin settings and choose **Bring your setup from Firebot or Streamer.bot**. woofx3 shows you what is coming across, and anything that can't, before anything changes.

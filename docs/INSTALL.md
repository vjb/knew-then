# Install it on a Jira site

You need Node 24, a Jira Cloud site where you can install apps, and [an account set up for the Forge CLI](https://developer.atlassian.com/platform/forge/getting-started/). Confluence and Rovo are optional. These steps haven't been repeated with the newest code.

```sh
npm install -g @forge/cli
forge login
cd app
npm ci
forge register      # gives the app your own ID in manifest.yml
forge deploy
forge install       # choose Jira; run it again for Confluence
```

Open a ticket with some history, click **View app actions** under its title, and choose **Knew Then**. If Rovo is on, **Ask what nobody asked** opens the agent at the moment you're viewing.

`forge register` matters: the ID in `manifest.yml` belongs to the original app, and you can't deploy to it.

## The sample story

[`app/seed/story.json`](../app/seed/story.json) is in the format of Jira's JSON importer. It has seven invented people, each with a placeholder such as `ACCOUNT-ID-OF-ADA-ISADORA`. Before importing, replace each placeholder with the account ID of a user on your site. The ID is the last part of the address of that person's Jira profile page.

Use seven different accounts if you can. With fewer, the story still reads the same, but the app can't tell who was missing from the conversation. The import hasn't been repeated since the placeholders were added.

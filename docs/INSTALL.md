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

The sample story is in [`app/seed/story.json`](../app/seed/story.json), in the format of Jira's JSON importer. Replace its account IDs with ones from your site first.

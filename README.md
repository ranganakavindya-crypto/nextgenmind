# NextGen Minds LMS

A custom learning site for NextGen Minds. Node.js, Express and SQLite. No Moodle, no page builder.

**Students** join live Zoom classes, watch recordings, download tutes, hand in assignments, sit quizzes and exams, see marks, ranks and attendance, upload bank slips and ask questions.
**Teachers** add all of the above to their own classes, mark work, correct attendance and download mark sheets for Excel.
**Admins** manage people, classes, fees, bank slips and site settings.

## Try it on your computer

Install [Node.js 22 or newer](https://nodejs.org), then in this folder:

```
npm install
npm run demo
npm start
```

Open http://localhost:3000. The demo password is `demo-pass-123` for `admin@demo.lk`, `teacher@demo.lk` and student `0700000001`.
To start again, stop the server and delete the `data` folder.

## Publish from GitHub (easiest)

1. **Upload with GitHub Desktop.** Install it from desktop.github.com and sign in. Choose **File > Add local repository**, pick this folder, click **create a repository**, then **Create repository**. Click **Publish repository** and keep **Keep this code private** ticked.
2. **Connect Render.** Sign up at render.com with your GitHub account and add a card. Choose **New > Blueprint** and pick this repository. Render reads `render.yaml`.
3. **Type your admin login.** For `ADMIN_LOGIN` use your phone number or email. For `ADMIN_PASSWORD` use 10 or more characters. Click **Deploy Blueprint**.
4. Open the `onrender.com` address Render shows you and log in.

**Change the site later:** edit files, then in GitHub Desktop click **Commit** and **Push**. Render updates the site by itself. Students' data stays on the disk.

**Your own domain:** in Render open the service, **Settings > Custom Domains**, add `learn.nextgenminds4u.com`, and create the DNS record it shows.

`.gitignore` keeps passwords, the database and student files out of GitHub.
GitHub Pages cannot run this site, because it only serves fixed files and an LMS needs a server and a database.

## Or use your own server

You need a VPS (Ubuntu 24.04, 2 CPU cores, 4 GB memory, 40 GB+ disk) and a domain or subdomain.
A subdomain such as `learn.nextgenminds4u.com` lets the Moodle site keep running while you move over.

1. **Point the domain.** In your domain's DNS add an `A` record from `learn` to the VPS IP address.
2. **Install Docker** on the VPS: `curl -fsSL https://get.docker.com | sudo sh`
3. **Open the firewall:** `sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw enable`
4. **Get the code.** For a private repository, first add a read-only deploy key (GitHub: repository Settings, Deploy keys).
   `git clone git@github.com:YOUR-USERNAME/nextgen-minds-lms.git && cd nextgen-minds-lms`
5. **Fill in the settings:** `cp .env.example .env && nano .env`. Set `DOMAIN`, `ADMIN_LOGIN` and `ADMIN_PASSWORD`.
6. **Start it:** `sudo docker compose up -d --build`
7. **Create the admin and the class list:** `sudo docker compose exec lms npm run setup`. Then remove `ADMIN_PASSWORD` from `.env`.
8. Open `https://your-domain`, log in, then set bank details in **Settings**, teachers in **People**, and fees and teachers in **Courses**.

**Update later:** `git pull && sudo docker compose up -d --build`

**Back up every night.** Run `sudo crontab -e` and add this line with your own folder:

```
30 2 * * * cd /home/ubuntu/nextgen-minds-lms && docker compose exec -T lms npm run backup && docker compose cp lms:/app/backups /home/ubuntu/lms-backups
```

Copy `/home/ubuntu/lms-backups` to another place (your computer or cloud storage) every week. A backup on the same server does not help if the server is lost.

**Restore:** stop the site, copy `lms.db` and `uploads` from a backup into the data volume, delete any `lms.db-wal` and `lms.db-shm` there, then start it.

## Zoom

Teachers can paste a Zoom link for each class. To have meetings created automatically, make a **Server-to-Server OAuth** app at marketplace.zoom.us with permission to create meetings, and put its three values in `.env`.
Meetings are created under the one Zoom account that owns the app. Your Zoom plan sets how many people can join and how long a class can run.

## Recordings

Upload the video to Google Drive, share it as **Anyone with the link, Viewer**, turn off downloads, and paste the link. It plays inside the LMS with the student's name over it.
This discourages sharing but cannot fully stop it. A technical student can still find the link, and Drive may pause a video that is watched too often. Unlisted YouTube also works. For stronger protection use a paid video host.

## Checks

- `npm test` runs the automatic tests.
- `npm run loadtest -- 200` rehearses an exam with 200 students at the same moment on a temporary database.

## Where things are

| Folder | What is in it |
|---|---|
| `src/db.js` | Database tables |
| `src/access.js` | Who may see what |
| `src/routes/` | Pages: public, home, course, exams, admin |
| `src/grading.js` | Marking and collecting papers |
| `public/` | Design, scripts, logo, fonts (Archivo and Noto Sans Sinhala, Open Font License) |
| `scripts/` | Setup, demo, backup, load test |

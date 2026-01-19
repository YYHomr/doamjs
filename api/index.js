import express from "express";
import multer from "multer";
import cookieParser from "cookie-parser";
import { put } from "@vercel/blob";
import { kv } from "@vercel/kv";
import { v4 as uuid } from "uuid";

const app = express();
const upload = multer({ storage: multer.memoryStorage() });

const UPLOAD_PASSWORD = "Blue!Falcon-72&RiverHorse";

// ===== Middleware =====
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// ===== Auth Middleware =====
function loginRequired(req, res, next) {
  if (req.cookies?.logged_in === "true") return next();
  return res.status(401).json({ error: "Unauthorized" });
}

// ===== Helpers =====
async function uploadFile(file, folder) {
  const ext = file.originalname.split(".").pop();
  const filename = `${folder}/${uuid()}.${ext}`;

  const blob = await put(filename, file.buffer, {
    access: "public",
    contentType: file.mimetype
  });

  return blob.url;
}

// ===== Auth =====
app.post("/login", (req, res) => {
  const { password } = req.body;
  if (password === UPLOAD_PASSWORD) {
    res.cookie("logged_in", "true", { httpOnly: true });
    return res.json({ success: true });
  }
  res.status(401).json({ error: "Invalid password" });
});

app.post("/logout", (req, res) => {
  res.clearCookie("logged_in");
  res.json({ success: true });
});

// ===== Games =====
app.get("/", async (req, res) => {
  const games = (await kv.get("games")) || [];
  const top_games = games.filter(g => g.is_top);
  res.json({ games, top_games });
});

app.post(
  "/upload",
  loginRequired,
  upload.fields([
    { name: "image", maxCount: 1 },
    { name: "extra_images" }
  ]),
  async (req, res) => {
    const games = (await kv.get("games")) || [];

    let imageUrl = null;
    if (req.files.image) {
      imageUrl = await uploadFile(req.files.image[0], "games");
    }

    const extraImages = [];
    if (req.files.extra_images) {
      for (const img of req.files.extra_images) {
        extraImages.push(await uploadFile(img, "games"));
      }
    }

    games.push({
      title: req.body.title,
      description: req.body.description,
      download_link: req.body.download_link,
      video_link: req.body.video_link,
      rating: Number(req.body.rating || 5),
      is_top: !!req.body.is_top,
      image: imageUrl,
      extra_images: extraImages
    });

    await kv.set("games", games);
    res.json({ success: true });
  }
);

app.delete("/delete/:index", loginRequired, async (req, res) => {
  const games = (await kv.get("games")) || [];
  games.splice(req.params.index, 1);
  await kv.set("games", games);
  res.json({ success: true });
});

app.get("/game/:index", async (req, res) => {
  const games = (await kv.get("games")) || [];
  const game = games[req.params.index];
  if (!game) return res.status(404).json({ error: "Not found" });
  res.json(game);
});

// ===== Blog =====
app.get("/blog", async (req, res) => {
  const posts = (await kv.get("blog")) || [];
  posts.sort((a, b) => b.created_at.localeCompare(a.created_at));
  res.json(posts);
});

app.post(
  "/admin/blog/add",
  loginRequired,
  upload.fields([
    { name: "images" },
    { name: "videos" },
    { name: "files" }
  ]),
  async (req, res) => {
    const posts = (await kv.get("blog")) || [];

    const images = [];
    for (const f of req.files.images || []) {
      images.push(await uploadFile(f, "blog"));
    }

    const videos = [];
    for (const f of req.files.videos || []) {
      videos.push(await uploadFile(f, "blog"));
    }

    const files = [];
    for (const f of req.files.files || []) {
      files.push(await uploadFile(f, "blog"));
    }

    posts.push({
      title: req.body.title,
      content: req.body.content,
      links: req.body.links || [],
      images,
      videos,
      files,
      created_at: new Date().toISOString()
    });

    await kv.set("blog", posts);
    res.json({ success: true });
  }
);

export default app;

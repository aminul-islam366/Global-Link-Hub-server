import express from "express";
import cors from "cors";
import { MongoClient, ServerApiVersion, ObjectId } from "mongodb";

const app = express();

/* ----------------------- Middleware ----------------------- */

app.use(
  cors({
    origin: ["http://localhost:5173", "https://your-frontend.vercel.app"],
    credentials: true,
  })
);

app.use(express.json());

/* ----------------------- MongoDB Setup ----------------------- */

const uri = process.env.URI;

if (!uri) {
  throw new Error("MongoDB URI is missing in environment variables");
}

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

let db;
let products;
let importedProducts;

/* ----------------------- DB Connection (Vercel Safe) ----------------------- */

async function connectDB() {
  if (!db) {
    await client.connect();
    db = client.db("GlobalLinkGubDataBase");
    products = db.collection("products");
    importedProducts = db.collection("importedProducts");
  }
}

connectDB();

/* ----------------------- Routes ----------------------- */

// Health Check
app.get("/", (req, res) => {
  res.send("Global Link Hub server is running 🚀");
});

/* ----------------------- Create Product ----------------------- */

app.post("/products", async (req, res) => {
  try {
    const product = {
      ...req.body,
      availableQuantity: Number(req.body.availableQuantity) || 0,
      createdAt: new Date(),
    };

    const result = await products.insertOne(product);
    res.status(201).send(result);
  } catch (error) {
    res.status(500).send({ message: "Failed to add product", error });
  }
});

/* ----------------------- Get Products (Pagination + Filter) ----------------------- */

app.get("/products", async (req, res) => {
  try {
    const { email, limit = 10, skip = 0 } = req.query;
    const query = {};

    if (email) query.seller_email = email;

    const result = await products
      .find(query)
      .sort({ createdAt: -1 })
      .skip(Number(skip))
      .limit(Number(limit))
      .toArray();

    const total = await products.countDocuments(query);

    res.send({ result, total });
  } catch (error) {
    res.status(500).send({ message: "Server error", error });
  }
});

/* ----------------------- Get Single Product ----------------------- */

app.get("/products/:id", async (req, res) => {
  try {
    const product = await products.findOne({
      _id: new ObjectId(req.params.id),
    });

    if (!product) {
      return res.status(404).send({ message: "Product not found" });
    }

    res.send(product);
  } catch (error) {
    res.status(500).send({ message: "Invalid product ID" });
  }
});

/* ----------------------- Update Product ----------------------- */

app.put("/products/:id", async (req, res) => {
  try {
    const updateDoc = {
      $set: req.body,
    };

    const result = await products.updateOne(
      { _id: new ObjectId(req.params.id) },
      updateDoc
    );

    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Update failed", error });
  }
});

/* ----------------------- Delete Product ----------------------- */

app.delete("/products/:id", async (req, res) => {
  try {
    const result = await products.deleteOne({
      _id: new ObjectId(req.params.id),
    });

    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Delete failed", error });
  }
});

/* ----------------------- Import Product (Safe Quantity Logic) ----------------------- */

app.put("/products/quantity/:id", async (req, res) => {
  try {
    const { quantity, user_email } = req.body;
    const qty = Number(quantity);

    if (!qty || qty <= 0) {
      return res.status(400).send({ message: "Invalid quantity" });
    }

    const product = await products.findOne({
      _id: new ObjectId(req.params.id),
    });

    if (!product) {
      return res.status(404).send({ message: "Product not found" });
    }

    if (product.availableQuantity < qty) {
      return res.status(400).send({
        message: "Insufficient stock",
      });
    }

    await products.updateOne(
      { _id: product._id },
      { $inc: { availableQuantity: -qty } }
    );

    const importData = {
      product_id: product._id,
      name: product.name,
      price: product.price,
      image: product.image,
      origin_country: product.origin_country,
      importQty: qty,
      user_email,
      importAt: new Date(),
    };

    const result = await importedProducts.insertOne(importData);
    res.send(result);
  } catch (error) {
    res.status(500).send({ message: "Import failed", error });
  }
});

/* ----------------------- Imported Products ----------------------- */

app.get("/importedProducts", async (req, res) => {
  const query = req.query.email ? { user_email: req.query.email } : {};

  const result = await importedProducts.find(query).toArray();
  res.send(result);
});

app.delete("/importedProducts/:id", async (req, res) => {
  const result = await importedProducts.deleteOne({
    _id: new ObjectId(req.params.id),
  });
  res.send(result);
});

export default app;

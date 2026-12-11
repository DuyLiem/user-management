// user-management/backend/server.js
const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

// Create an Express application
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Load environment variables from .env file
require("dotenv").config();

// Connect to MongoDB
mongoose
    .connect(process.env.MONGO_DB_URI)
    .then(() => console.log("Connected to MongoDB"))
    .catch((err) => console.error("MongoDB Error:", err));

// Define User schema and model
const UserSchema = new mongoose.Schema({
    name: {
        type: String,
        required: [true, "Tên không được để trống"],
        minlength: [2, "Tên phải có ít nhất 2 ký tự"],
        trim: true
    },

    age: {
        type: Number,
        required: [true, "Tuổi không được để trống"],
        min: [0, "Tuổi phải >= 0"],
        validate: {
            validator: Number.isInteger,
            message: "Tuổi phải là số nguyên"
        }
    },
    email: {
        type: String,
        required: [true, "Email không được để trống"],
        match: [/^\S+@\S+\.\S+$/, "Email không hợp lệ"],
        trim: true,
        lowercase: true,
        unique: true
    },
    address: {
        type: String,
        trim: true
    }
});


// Create User model
const User = mongoose.model("User", UserSchema);

// Chuẩn hóa tiếng Việt về dạng không dấu
function removeVietnameseTones(str) {
    return str
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/Đ/g, "D")
        .toLowerCase();
}

// Tạo Regex tìm kiếm không phân biệt dấu tiếng Việt
function createVietnameseRegex(str) {
    const charMap = {
        a: "[aàáảãạăằắẳẵặâầấẩẫậ]",
        e: "[eèéẻẽẹêềếểễệ]",
        i: "[iìíỉĩị]",
        o: "[oòóỏõọôồốổỗộơờớởỡợ]",
        u: "[uùúủũụưừứửữự]",
        y: "[yỳýỷỹỵ]",
        d: "[dđ]"
    };

    return removeVietnameseTones(str)
        .split("")
        .map(char =>
            charMap[char] ||
            char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        )
        .join("");
}

// API endpoint to get all users
app.get("/api/users", async (req, res) => {
    try {
        // Pagination and search parameters
        const page = Math.max(1, parseInt(req.query.page) || 1);
        
        // Limit the number of users returned to a maximum of 100
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit) || 5));

        // Search parameter
        const search = (req.query.search || "").trim();

        // Build the filter object for search
        const searchRegex = createVietnameseRegex(search);

        const filter = search
            ? {
                $or: [
                    { name: { $regex: searchRegex, $options: "i" } },
                    { email: { $regex: searchRegex, $options: "i" } },
                    { address: { $regex: searchRegex, $options: "i" } }
                ]
            }
            : {};

        // Calculate the number of documents to skip for pagination
        const skip = (page - 1) * limit;

        // Fetch users and total count in parallel
        const [users, total] = await Promise.all([
            User.find(filter)
                .sort({ _id: 1 })
                .skip(skip)
                .limit(limit),

            User.countDocuments(filter)
        ]);

        // Calculate total pages
        const totalPages = Math.ceil(total / limit);

        // Return the paginated users along with pagination info
        res.json({
            page,
            limit,
            total,
            totalPages,
            data: users
        });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

// API endpoint to create a new user
app.post("/api/users", async (req, res) => {
    try {
        //Nhận dữ liệu
        const { name, age, email, address } = req.body;

        // Tạo người dùng
        const newUser = await User.create({
            name,
            age,
            email,
            address
        });

        // Trả kết quả
        res.status(201).json({
            message: "Tạo người dùng thành công",
            data: newUser
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// API endpoint to update a user by ID
app.put("/api/users/:id", async (req, res) => {
    try {
        // Lấy ID người dùng
        const { id } = req.params;

        // Kiểm tra ID
        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                error: "ID không hợp lệ"
            });
        }
        
        // Lấy dữ liệu cập nhật từ request body
        const allowedFields = ["name", "age", "email", "address"];
        const updateData = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updateData[field] = req.body[field];
            }
        }
        // Cập nhật dữ liệu
        const updatedUser = await User.findByIdAndUpdate(
            id,
            { $set: updateData },
            { new: true, runValidators: true }
        );
        // Trả về kết quả
        if (!updatedUser) {
            return res.status(404).json({
                error: "Không tìm thấy người dùng"
            });
        }

        res.status(200).json({
            message: "Cập nhật người dùng thành công",
            data: updatedUser
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// API endpoint to delete a user by ID
app.delete("/api/users/:id", async (req, res) => {
    try {
        // Lấy ID và kiểm tra ID
        const { id } = req.params;

        if (!mongoose.isValidObjectId(id)) {
            return res.status(400).json({
                error: "ID không hợp lệ"
            });
        }

        // Xóa người dùng
        const deletedUser = await User.findByIdAndDelete(id);

        // Kiểm tra kết quả xóa
        if (!deletedUser) {
            return res.status(404).json({
                error: "Không tìm thấy người dùng"
            });
        }

        // Trả về kết quả
        res.status(200).json({
            message: "Xóa người dùng thành công"
        });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Routes
const PORT = process.env.PORT || 3001;
app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on port ${PORT}`);
});
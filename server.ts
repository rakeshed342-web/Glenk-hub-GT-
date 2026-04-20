import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { Resend } from "resend";
import dotenv from "dotenv";
import { createServer } from "http";
import { Server } from "socket.io";

dotenv.config();

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const ADMIN_EMAIL = "jdas08241@gmail.com";

interface JoinRequest {
  id: string;
  playerName: string;
  gameId: string;
  phone?: string;
  email?: string;
  tournamentId: string;
  tournamentTitle: string;
  status: 'pending' | 'approved';
  roomId?: string;
  roomPass?: string;
  timestamp: number;
}

interface Tournament {
  id: string;
  title: string;
  prize: string;
  date: string;
  slots: string;
  type: 'Solo' | 'Duo' | 'Squad';
  status: 'Open' | 'Full' | 'Ongoing';
  entryFee: number;
  image: string;
}

let tournaments: Tournament[] = [];
let tournamentRooms: Record<string, { roomId: string; roomPass: string }> = {};

const generateTournaments = () => {
  let idCounter = 1;
  const categories = [
    { titlePrefix: 'FREE', fee: 0, prize: '₹200' },
    { titlePrefix: '199 RUPEE', fee: 199, prize: '₹1,500' },
    { titlePrefix: '499 RUPEE', fee: 499, prize: '₹4,000' },
    { titlePrefix: '1999 RUPEE', fee: 1999, prize: '₹20,000' }
  ];
  const modes = ['Solo', 'Duo', 'Squad'] as const;
  const gameTypes = ['BR', 'CS', 'Lone Wolf'];
  const images = [
    'https://images.unsplash.com/photo-1542751371-adc38448a05e?auto=format&fit=crop&q=80&w=800',
    'https://images.unsplash.com/photo-1534423861386-85a16f5d13fd?auto=format&fit=crop&q=80&w=800',
    'https://images.unsplash.com/photo-1511512578047-dfb367046420?auto=format&fit=crop&q=80&w=800',
    'https://images.unsplash.com/photo-1552820728-8b83bb6b773f?auto=format&fit=crop&q=80&w=800'
  ];

  categories.forEach(cat => {
    for (let i = 0; i < 10; i++) {
      const mode = modes[i % modes.length];
      const gameType = gameTypes[i % gameTypes.length];
      const totalSlots = mode === 'Solo' ? 48 : (mode === 'Duo' ? 24 : 12);
      const isOpen = i % 4 !== 0; // Some are full
      const currentSlots = isOpen ? Math.floor(Math.random() * (totalSlots - 1)) : totalSlots;
      
      const tId = (idCounter++).toString();
      tournaments.push({
        id: tId,
        title: `${cat.titlePrefix} ${gameType} ${mode.toUpperCase()} #${i+1}`,
        prize: cat.prize,
        date: `2${i % 9 + 1} MAR`,
        slots: `${currentSlots}/${totalSlots}`,
        type: mode,
        status: isOpen ? 'Open' : 'Full',
        entryFee: cat.fee,
        image: images[i % images.length]
      });

      // Default generated valid room info for demo
      tournamentRooms[tId] = {
        roomId: Math.floor(10000000 + Math.random() * 90000000).toString(),
        roomPass: Math.floor(100 + Math.random() * 900).toString()
      };
    }
  });

  const bigModes = ['Solo', 'Squad', 'Duo', 'Squad', 'Solo'] as const;
  for (let i = 0; i < 5; i++) {
    const mode = bigModes[i];
    const totalSlots = mode === 'Solo' ? 48 : (mode === 'Duo' ? 24 : 12);
    const tId = (idCounter++).toString();
    tournaments.push({
      id: tId,
      title: `GRAND 10K ${mode.toUpperCase()} #${i+1}`,
      prize: '₹1,00,000',
      date: `2${i % 9 + 5} MAR`,
      slots: `10/${totalSlots}`,
      type: mode,
      status: 'Open',
      entryFee: 10000,
      image: images[i % images.length]
    });
    tournamentRooms[tId] = {
      roomId: Math.floor(10000000 + Math.random() * 90000000).toString(),
      roomPass: Math.floor(100 + Math.random() * 900).toString()
    };
  }
};

generateTournaments();

// In-memory store (volatile, but works for demo)
let joinRequests: JoinRequest[] = [];

interface UserData {
  name: string;
  coins: number;
  redeemedCodes: string[];
  weeklyRedeemCount: number;
  lastRedeemWeek: number;
  friends: Friend[];
  friendRequests: FriendRequest[];
  history: any[];
  achievements: any[];
}

interface Friend {
  uid: string;
  name: string;
  status: 'online' | 'offline';
}

interface FriendRequest {
  fromUid: string;
  fromName: string;
  timestamp: number;
}

interface TournamentInvite {
  fromUid: string;
  fromName: string;
  tournamentId: string;
  tournamentTitle: string;
  timestamp: number;
}

interface PaymentRequest {
  id: string;
  email: string;
  amount: number;
  proof: string;
  status: 'pending' | 'approved' | 'rejected';
  timestamp: number;
}

let users: Record<string, UserData> = {};
let paymentRequests: PaymentRequest[] = [];

const REDEEM_CODES = ['gtworrior', '0glenk0', 'ytglenkyt', 'skytbhai', '12op12', '0boss0'];
const WEEKLY_COIN_LIMIT = 200;

function getWeekNumber(d: Date) {
  d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  var yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  var weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return weekNo;
}

const indianNames = [
  "Aarav", "Vihaan", "Ananya", "Diya", "Advik", "Kabir", "Anika", "Navya", "Ayaan", "Shaurya",
  "Myra", "Aarohi", "Ira", "Rohan", "Amit", "Rahul", "Priya", "Sneha", "Vikram", "Karan",
  "Pooja", "Aditya", "Neha", "Rohit", "Shruti", "Manish", "Kiran", "Sanjay", "Divya", "Suresh",
  "Ramesh", "Riya", "Arjun", "Karthik", "Manoj", "Kavya", "Deepak", "Ajay", "Vijay", "Akash",
  "Vishal", "Anil", "Sunil", "Prakash", "Rajesh", "Mahesh", "Dinesh", "Nitin", "Gaurav", "Saurabh",
  "Ashish", "Vikas", "Yash", "Ravi", "Abhishek", "Harsh", "Prashant", "Sumit", "Naveen", "Tarun",
  "Varun", "Mohit", "Aryan", "Rishabh", "Ayush", "Dhruv", "Om", "Pranav", "Rudra", "Ishaan",
  "Dev", "Atharva", "Lakshya", "Vedant", "Aakash", "Gautam", "Siddharth", "Rajat", "Nishant", "Akhil",
  "Anurag", "Mayank", "Tushar", "Abhinav", "Shashank", "Prateek", "Ritesh", "Ankit", "Piyush", "Lalit",
  "Hemant", "Bhavesh", "Jatin", "Kunal", "Nikhil", "Praveen", "Sagar", "Sameer", "Sandip", "Santosh"
];

const gamingTags = ["_YT", "_007", "Gaming", "Pro", "Killer", "King", "Queen", "Boss", "Op", "Hacker", "_FF", "Striker"];

let leaderboard = Array.from({ length: 100 }).map((_, i) => {
  const baseName = indianNames[i % indianNames.length];
  const tag = gamingTags[i % gamingTags.length];
  const isPrefix = i % 3 === 0;
  const playerName = isPrefix ? `${tag}_${baseName}` : `${baseName}${tag}`;

  return {
    id: `player_${i}`,
    name: playerName,
    points: 2500 - (i * 15),
    kills: 145 - Math.floor(i * 1.2),
    uid: Math.floor(1000000000 + Math.random() * 9000000000).toString()
  };
});

const top5 = [
  { id: 'p1', name: "Rahul_Boss", points: 2500, kills: 145, uid: "1234567890" },
  { id: 'p2', name: "Pro_Amit", points: 2100, kills: 120, uid: "2345678901" },
  { id: 'p3', name: "Priya_YT", points: 1950, kills: 110, uid: "3456789012" },
  { id: 'p4', name: "Rohan_007", points: 1800, kills: 95, uid: "4567890123" },
  { id: 'p5', name: "Op_Vikram", points: 1650, kills: 88, uid: "5678901234" },
];

for (let i = 0; i < 5; i++) {
  leaderboard[i] = top5[i];
}

async function startServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"]
    }
  });

  const PORT = 3000;

  app.use(express.json());

  // Socket.io integration
  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);
    socket.on("disconnect", () => console.log("Client disconnected"));
  });

  // --- User API ---

app.get("/api/tournaments", (req, res) => {
    res.json(tournaments);
  });

  app.post("/api/user/init", (req, res) => {
    const { userId } = req.body;
    if (!users[userId]) {
      const generatedName = `Agent_${userId.slice(0,4).toUpperCase()}`;
      users[userId] = {
        name: generatedName,
        coins: 0,
        redeemedCodes: [],
        weeklyRedeemCount: 0,
        lastRedeemWeek: getWeekNumber(new Date()),
        friends: [],
        friendRequests: [],
        history: [
          { id: '1', title: 'TRAINING GROUND', result: 'COMPLETED', points: +50, date: new Date(Date.now() - 86400000).toISOString().split('T')[0] }
        ],
        achievements: [
          { id: 'a1', title: 'First Blood', desc: 'Got first kill in a match', rarity: 'common', icon: 'sword' },
          { id: 'a2', title: 'Survivor', desc: 'Placed Top 10 in Solo', rarity: 'rare', icon: 'shield' },
          { id: 'a3', title: 'Deadeye', desc: 'Landed 5 headshots in a single round', rarity: 'epic', icon: 'crosshair' },
          { id: 'a4', title: 'Champion', desc: 'Won a tournament', rarity: 'legendary', icon: 'crown' }
        ]
      };
    }
    res.json(users[userId]);
  });

  app.post("/api/user/update", (req, res) => {
    const { userId, name } = req.body;
    if (!users[userId]) return res.status(404).json({ error: "User not found" });
    
    if (name) {
      if (name.length < 3 || name.length > 20) {
        return res.status(400).json({ error: "Name must be 3-20 characters" });
      }
      users[userId].name = name;
    }
    
    res.json({ success: true, user: users[userId] });
  });

  app.post("/api/user/redeem", (req, res) => {
    const { userId, code } = req.body;
    const user = users[userId];
    if (!user) return res.status(404).json({ error: "User not found" });

    const cleanCode = code.toLowerCase().trim();
    if (!REDEEM_CODES.includes(cleanCode)) {
      return res.status(400).json({ error: "Invalid redeem code" });
    }

    if (user.redeemedCodes.includes(cleanCode)) {
      return res.status(400).json({ error: "Code already redeemed" });
    }

    const currentWeek = getWeekNumber(new Date());
    if (user.lastRedeemWeek !== currentWeek) {
      user.weeklyRedeemCount = 0;
      user.lastRedeemWeek = currentWeek;
    }

    if (user.weeklyRedeemCount + 100 > WEEKLY_COIN_LIMIT) {
      return res.status(400).json({ error: "Weekly limit of 200 coins reached" });
    }

    user.coins += 100;
    user.weeklyRedeemCount += 100;
    user.redeemedCodes.push(cleanCode);

    res.json({ success: true, coins: user.coins, message: "100 coins added!" });
  });

  app.post("/api/user/payment", (req, res) => {
    const { userId, email, amount, proof } = req.body;
    const newPayment: PaymentRequest = {
      id: Math.random().toString(36).substring(2, 9),
      email,
      amount: Number(amount),
      proof,
      status: 'pending',
      timestamp: Date.now()
    };
    paymentRequests.push(newPayment);
    res.json({ success: true, message: "Payment proof submitted for verification" });
  });

  app.post("/api/friends/request", (req, res) => {
    const { fromUid, fromName, toUid } = req.body;
    if (!users[toUid]) return res.status(404).json({ error: "Target agent not found" });
    
    // Prevent self or duplicate
    if (fromUid === toUid) return res.status(400).json({ error: "Cannot sync with own identity" });
    if (users[toUid].friendRequests.find(r => r.fromUid === fromUid)) return res.status(400).json({ error: "Uplink request already pending" });
    if (users[toUid].friends.find(f => f.uid === fromUid)) return res.status(400).json({ error: "Already synchronized" });

    users[toUid].friendRequests.push({ fromUid, fromName, timestamp: Date.now() });
    
    // Notify target via socket if connected
    io.emit(`notification:${toUid}`, {
      id: Math.random().toString(36).substring(7),
      type: 'friend_request',
      title: 'UPLINK REQUEST',
      message: `${fromName} is requesting tactical synchronization.`,
      timestamp: Date.now(),
      data: { fromUid, fromName }
    });

    res.json({ success: true });
  });

  app.post("/api/friends/accept", (req, res) => {
    const { userId, fromUid, fromName } = req.body;
    const user = users[userId];
    if (!user) return res.status(404).json({ error: "User not found" });

    user.friendRequests = user.friendRequests.filter(r => r.fromUid !== fromUid);
    user.friends.push({ uid: fromUid, name: fromName, status: 'online' });

    // Also add current user to other user's friends list
    if (users[fromUid]) {
      const currentUserName = user.name || "Agent ALPHA";
      users[fromUid].friends.push({ uid: userId, name: currentUserName, status: 'online' });
      io.emit(`notification:${fromUid}`, {
        id: Math.random().toString(36).substring(7),
        type: 'update',
        title: 'UPLINK ESTABLISHED',
        message: `Tactical synchronization with ${currentUserName} verified.`,
        timestamp: Date.now()
      });
    }

    res.json({ success: true, friends: user.friends });
  });

  app.post("/api/tournaments/invite", (req, res) => {
    const { fromUid, fromName, toUid, tournamentId, tournamentTitle } = req.body;
    
    io.emit(`notification:${toUid}`, {
      id: Math.random().toString(36).substring(7),
      type: 'invite',
      title: 'COMBAT INVITE',
      message: `${fromName} has requested your presence in ${tournamentTitle}.`,
      timestamp: Date.now(),
      data: { fromUid, fromName, tournamentId, tournamentTitle }
    });

    res.json({ success: true });
  });

  // Simulate real-time leaderboard updates
  setInterval(() => {
    if (io.sockets.sockets.size > 0) {
      const randomIndex = Math.floor(Math.random() * 10); // Focus on top 10 for visibility
      const pointBoost = Math.floor(Math.random() * 50) + 10;
      const killBoost = Math.floor(Math.random() * 3) + 1;
      
      leaderboard[randomIndex].points += pointBoost;
      leaderboard[randomIndex].kills += killBoost;
      
      // Re-sort
      leaderboard.sort((a, b) => b.points - a.points);
      
      io.emit("leaderboard:update", leaderboard);
    }
  }, 10000); // Update every 10 seconds if anyone is connected

  // --- Admin API ---

  app.post("/api/admin/payments", (req, res) => {
    const { password } = req.body;
    if (password !== process.env.ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    res.json(paymentRequests);
  });

  app.post("/api/admin/approve-payment", (req, res) => {
    const { password, paymentId, userId } = req.body;
    if (password !== process.env.ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const payment = paymentRequests.find(p => p.id === paymentId);
    if (!payment) return res.status(404).json({ error: "Payment not found" });

    payment.status = 'approved';
    
    // Add coins to user (assuming 1 coin per 1 unit of money for simplicity)
    if (users[userId]) {
      users[userId].coins += payment.amount;
    }

    // Broadcast notification
    io.emit("notification", {
      type: "reward",
      title: "Credits Approved",
      message: `Your deposit of ${payment.amount} credits has been verified.`,
      timestamp: Date.now()
    });

    res.json({ success: true });
  });

  // --- API Routes ---

  // User: Submit Join Request
  app.post("/api/join", async (req, res) => {
    const { playerName, gameId, phone, email, tournamentId, tournamentTitle, userId } = req.body;
    
    if (!playerName || !gameId || !phone || !email || !tournamentId || !userId) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const user = users[userId];
    if (!user) return res.status(404).json({ error: "User not found" });

    const foundTournament = tournaments.find(t => t.id === tournamentId);
    if (!foundTournament) return res.status(404).json({ error: "Tournament not found" });

    const fee = foundTournament.entryFee;
    if (user.coins < fee) {
      return res.status(400).json({ error: "Insufficient coins" });
    }

    user.coins -= fee;

    const roomInfo = tournamentRooms[tournamentId];

    const newRequest: JoinRequest = {
      id: Math.random().toString(36).substring(2, 9),
      playerName,
      gameId,
      phone,
      email,
      tournamentId,
      tournamentTitle,
      status: 'approved', // Auto-approve since they paid
      roomId: roomInfo?.roomId,
      roomPass: roomInfo?.roomPass,
      timestamp: Date.now(),
    };

    joinRequests.push(newRequest);

    // Send Email to Admin
    if (resend) {
      try {
        await resend.emails.send({
          from: 'GT Tournament <onboarding@resend.dev>',
          to: ADMIN_EMAIL,
          subject: `New Join Request: ${playerName} for ${tournamentTitle}`,
          html: `
            <h1>New Tournament Registration</h1>
            <p><strong>Player:</strong> ${playerName}</p>
            <p><strong>Game ID:</strong> ${gameId}</p>
            <p><strong>Tournament:</strong> ${tournamentTitle}</p>
            <p><strong>Request ID:</strong> ${newRequest.id}</p>
            <p><strong>Fee Deducted:</strong> ${fee} coins</p>
            <hr/>
            <p>Go to the Admin Dashboard to approve and provide Room ID/Pass.</p>
          `,
        });
      } catch (error) {
        console.error("Failed to send email:", error);
      }
    } else {
      console.warn("RESEND_API_KEY not found. Email not sent.");
    }

    res.json({ 
      success: true, 
      requestId: newRequest.id, 
      coins: user.coins,
      roomId: roomInfo?.roomId || 'TBA',
      roomPass: roomInfo?.roomPass || 'TBA'
    });
  });

  // User: Check Status
  app.get("/api/status/:requestId", (req, res) => {
    const request = joinRequests.find(r => r.id === req.params.requestId);
    if (!request) {
      return res.status(404).json({ error: "Request not found" });
    }
    
    // Merge with global tournament room info if approved
    const globalRoom = tournamentRooms[request.tournamentId];
    const response = {
      ...request,
      roomId: request.roomId || globalRoom?.roomId,
      roomPass: request.roomPass || globalRoom?.roomPass,
    };
    
    res.json(response);
  });

  // Admin: Get All Data
  app.post("/api/admin/data", (req, res) => {
    const { password } = req.body;
    if (password !== process.env.ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    res.json({
      requests: joinRequests,
      rooms: tournamentRooms
    });
  });

  // Admin: Set Global Room Info
  app.post("/api/admin/set-room", (req, res) => {
    const { password, tournamentId, roomId, roomPass } = req.body;
    if (password !== process.env.ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    tournamentRooms[tournamentId] = { roomId, roomPass };
    
    io.emit("notification", {
      type: "update",
      title: "Room Credentials Updated",
      message: `New Room ID and Password are now available for tournament ID: ${tournamentId}`,
      timestamp: Date.now()
    });

    res.json({ success: true });
  });

  // --- Operator API ---

  app.post("/api/operator/tournaments/add", (req, res) => {
    const { password, tournament, roomId, roomPass } = req.body;
    if (password !== process.env.OPERATOR_PASSWORD) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const newTournament: Tournament = {
      ...tournament,
      id: Math.random().toString(36).substring(2, 9),
      status: 'Open'
    };

    if (roomId || roomPass) {
      tournamentRooms[newTournament.id] = { 
        roomId: roomId || '', 
        roomPass: roomPass || '' 
      };
    }

    tournaments.unshift(newTournament);

    io.emit("notification", {
      type: "tournament",
      title: "New Objective Detected",
      message: `${newTournament.title} is now active and accepting deployments.`,
      timestamp: Date.now()
    });

    res.json({ success: true, tournament: newTournament });
  });

  // Admin: Approve Request
  app.post("/api/admin/approve", (req, res) => {
    const { password, requestId, roomId, roomPass } = req.body;
    if (password !== process.env.ADMIN_PASSWORD) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const index = joinRequests.findIndex(r => r.id === requestId);
    if (index === -1) {
      return res.status(404).json({ error: "Request not found" });
    }

    joinRequests[index] = {
      ...joinRequests[index],
      status: 'approved',
      roomId,
      roomPass,
    };

    res.json({ success: true });
  });

  // --- Vite Middleware ---

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

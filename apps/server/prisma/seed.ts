import { prisma } from '../src/config/database.config.js'
try { await prisma.platformConfig.upsert({where:{key:'enabledGames'},update:{},create:{key:'enabledGames',value:['CARO','CHESS','PICTIONARY','XIANGQI','UNO','MEONO']}}); console.log('Default game catalog seeded; existing settings preserved.') } finally { await prisma.$disconnect() }

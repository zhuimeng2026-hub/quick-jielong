const { statSync } = require('node:fs')
const os = require('node:os')
const schedule = require('node-schedule')
const { datetime } = require("../common/date")
const logger = require("../common/logger")
const config = require("../config")
const Entry = require("../db/Entry")
const Jielong = require("../db/Jielong")
const { OpLog } = require("../db/System")
const User = require("../db/User")
const { ADD_ON, DAY } = require("../fields")
const { withCache } = require("./CacheService")
const { stats } = require('../common/cache')

/**
 * 清理过期日志
 * @returns {Promise<Number>} 删除的记录数
 */
const cleanOpLog = async ()=>{
    const maxDay = parseInt(config.sys.logMax)
    if(!maxDay || maxDay<=0)
        return 0

    const time = Date.now() - maxDay*24*60*60*1000
    const count = await OpLog.query().where(ADD_ON, "<", time).delete()

    count && logger.info(`已清理 ${count} 条过期日志（保留 ${maxDay} 天）`)
    return count
}

module.exports = {
    /**
     *
     * @param {OpLog} op
     * @param {String} mod
     * @param {Boolean}
     */
    saveOpLog : (op, showLogger=true)=>{
        if(config.sys.log){
            if(!op.addOn)
                op.addOn = Date.now()

            OpLog.query().insert(op).then()
        }

        showLogger && logger.info(`${op.uid}${op.summary}`)
    },

    cleanOpLog,

    /**
     * 启动定时任务：每日清理过期日志
     */
    setupScheduledJobs : ()=>{
        if(!config.sys.log || !parseInt(config.sys.logMax))
            return

        schedule.scheduleJob('0 3 * * *', ()=>{
            cleanOpLog().catch(e=> logger.error("清理过期日志出错", e))
        })
        logger.info(`已启用日志清理任务（每日03:00，保留 ${config.sys.logMax} 天）`)
    },

    dashboard : async ()=> withCache(`dashboard`, async ()=>{
        let time = Date.now() - 7*24*60*60*1000
        return {
            'recentUser'        : await User.count(ADD_ON, time, ">="),
            'recentJielong'     : await Jielong.count(ADD_ON, time, ">="),
            'recentEntry'       : await Entry.count(DAY, time, ">="),
            'user'              : await User.count(),
            'jielong'           : await Jielong.count(),
            'entry'             : await Entry.count(),
            'os'                : `${os.platform()} / Node ${process.version}`,
            'uptime'            : datetime(new Date(Date.now() - process.uptime()*1000)),
            'mem'               : process.memoryUsage.rss(),
            'db'                : statSync(config.db.file).size,
            'cache'             : stats().vsize,
            'updateOn'          : datetime()
        }
    })
}

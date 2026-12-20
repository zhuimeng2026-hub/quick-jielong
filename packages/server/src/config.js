const { readFileSync, existsSync, statSync, watch } = require('node:fs')
const { debounce, merge } = require('lodash')
const logger = require('./common/logger')
const { CONFIG_FILE } = require('./fields')

const configFile = CONFIG_FILE

/**
 * 出厂默认密钥（随仓库公开，切勿在生产环境使用）
 * secret.autoInit 会在启动时检测到这些默认值时自动重新生成
 */
const DEFAULT_SM4_KEY = "77db34252a08bde6a105a88424ff6483"
const DEFAULT_JWT_KEY = "73ac265dbb88aa1edd8addceb7c1c7ac"

const config = {
    port: 10002,
    //跨域支持：开发环境默认开启，生产环境默认关闭（可由 config.json 覆盖）
    cors: !global.isPro,
    dataDir: "data",        //附近保存路径
    wwwDir: "www",          //静态资源目录
    wwwPrefix: "/www/",     //静态资源前缀，默认 /
    img: {
        toWebp: true,       //是否转换为 webp 格式
        exts: ["JPG","PNG","JPEG"],
        quality: 60,        //webp 质量（0到100）
    },
    appId:"wx5cfb481a6671ac83",
    appSecret:"",
    expireDay: 5,           //默认过期天数
    db: {
        prefix: "",
        type: "sqlite3",
        host: "localhost",
        port: 3306,
        user: "root",
        password: "",
        database: "jielong",
        uri:"",
        file:"jielong.db"
    },
    secret: {
        autoInit: true,
        sm4Key: DEFAULT_SM4_KEY,
        jwtKey: DEFAULT_JWT_KEY,
        jwtExpire: 180,
        // 携带 JWT 的请求头名称，请填写小写
        header: "token",
        // 管理员ID
        adminIds:["oje73676eurApzp4BslyTFa4AycA"]
    },
    /**
     * 同系列接龙时长限定，add on 2025-08-05
     * key 为用户ID，value 为时长（天）
     * 设置后，如果用户参与指定用户（key）发起接龙时，判断在指定时长（value）内是否参与过同系列接龙
     * 一旦参与，则报错
     */
    periodLimits:{},
    http: {
        // /common/** 资源的缓存时间，设置小于等于0则不推荐缓存头
        commonExpire: 3600
    },
    sys :{
        log: true,              //是否记录操作日志
        logMax: 360,            //日志存活天数
    }
}

const loadConfig = ()=> {
    let fileCfg = JSON.parse(readFileSync(configFile, { encoding: 'utf-8' }))
    merge(config, fileCfg)
    return fileCfg
}

if(existsSync(configFile) && statSync(configFile).isFile()){
    let fileCfg = loadConfig()
    //开启监听
    const onConfigChange = debounce(()=>{
        logger.info("监听到配置文件变化 :)", configFile)
        loadConfig()
    }, 1000)

    //仅当生产模式才监听配置文件的变动
    if(global.isPro)
        watch(configFile, onConfigChange)

    global.isDebug && logger.debug(`从${configFile}中读取配置文件`, fileCfg)
}

/**
 * 自动初始化密钥
 * 仓库中的默认密钥是公开的，若部署时未执行 `--config` 生成配置文件，
 * 则直接使用默认密钥会存在安全隐患。此处在检测到仍为默认值时自动重新生成，
 * 并写回配置文件持久化（避免每次重启都变，导致已签发的 TOKEN 失效）。
 */
const autoInitSecret = ()=>{
    if(!config.secret.autoInit)
        return

    const isDefaultSm4 = config.secret.sm4Key == DEFAULT_SM4_KEY
    const isDefaultJwt = config.secret.jwtKey == DEFAULT_JWT_KEY

    if(!isDefaultSm4 && !isDefaultJwt)
        return

    const { createSm4Key } = require('./common/secret')
    const newSm4 = isDefaultSm4? createSm4Key(): config.secret.sm4Key
    const newJwt = isDefaultJwt? createSm4Key(): config.secret.jwtKey

    //先持久化成功，再替换内存中的密钥：
    //若写入失败仍沿用默认值，避免出现「本次运行用新密钥、重启后又变回默认值」的错乱
    try{
        const { writeFileSync } = require('node:fs')
        let fileCfg = {}
        if(existsSync(configFile) && statSync(configFile).isFile())
            fileCfg = JSON.parse(readFileSync(configFile, { encoding: 'utf-8' }))

        merge(fileCfg, { secret: { sm4Key: newSm4, jwtKey: newJwt } })
        writeFileSync(configFile, JSON.stringify(fileCfg, null, 4), { encoding: 'utf-8' })

        config.secret.sm4Key = newSm4
        config.secret.jwtKey = newJwt
        logger.info(`检测到仍在使用默认密钥，已自动重新生成并写入 ${configFile}`)
    }catch(e){
        logger.error(`自动生成密钥失败，将继续使用默认密钥。请手动执行 node server.js --config 生成配置文件`, e)
    }
}

//由 --config 命令显式生成配置文件时无需自动初始化
//注意：server.js 中 process.argv.splice(2) 会把参数从 argv 中移除，
//因此此处改为读取环境变量标记（由 server.js 在解析参数后设置）
if(!global.isGenConfig)
    autoInitSecret()

module.exports = config

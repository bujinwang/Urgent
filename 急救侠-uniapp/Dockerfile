# ============================================================
# 急救侠 前端 H5 — 多阶段构建
# ============================================================

# ---- Build stage ----
FROM node:22-alpine AS builder

WORKDIR /app

# uni-app 编译通常不需要原生工具链；保留 python3/make/g++ 以备个别原生依赖
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json ./
RUN npm ci --legacy-peer-deps

COPY . .

# 腾讯位置服务「浏览器端」Key —— 由 CD 的 build-args 注入（GitHub Secret: VITE_TMAP_KEY）。
# 不填 ⇒ 空字符串 ⇒ 按 PRD D3 自动降级为草图，**构建不会失败**。
# ⚠️ 前端 Key 必然明文出现在 JS 产物里，唯一有效防线是 lbs.qq.com 侧的 Referer 白名单。
# 位置刻意放在 build 之前、依赖安装之后：轮换 Key 只重跑构建层，不重跑 npm ci。
ARG VITE_TMAP_KEY=""
ENV VITE_TMAP_KEY=${VITE_TMAP_KEY}

# H5 构建，产物默认输出到 dist/build/h5
RUN npm run build:h5

# ---- Runtime stage ----
FROM nginx:alpine

# SPA 静态资源
COPY --from=builder /app/dist/build/h5 /usr/share/nginx/html

# 反代 /api 与 /uploads 到后端（服务名 server:3001，见 docker-compose.yml）
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]

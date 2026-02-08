<script setup lang="ts">
defineProps<{
  h1: string
  h3: string
  imageUrl: string
}>()
</script>

<template>
  <div class="card hobby-card">
    <div class="background-image" :style="{ backgroundImage: `url(${imageUrl})` }"></div>
    <div class="overlay"></div>
    <div class="particles">
      <div class="particle" v-for="i in 10" :key="i"></div>
    </div>
    <div class="content">
      <div class="icon">🎨</div>
      <h1 class="main-title">{{ h1 }}</h1>
      <p class="subtitle">{{ h3 }}</p>
    </div>
  </div>
</template>

<style scoped>
.card {
  width: 100%;
  height: 100%;
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}

.background-image {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background-size: cover;
  background-position: center;
  filter: blur(2px) brightness(0.5);
  transform: scale(1.05);
}

.overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: linear-gradient(135deg, rgba(99, 102, 241, 0.3) 0%, rgba(139, 92, 246, 0.25) 100%);
}

.particles {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}

.particle {
  position: absolute;
  width: 6px;
  height: 6px;
  background: rgba(255, 255, 255, 0.6);
  border-radius: 50%;
  animation: float-particle 8s infinite ease-in-out;
}

.particle:nth-child(1) {
  left: 10%;
  top: 20%;
  animation-delay: 0s;
}
.particle:nth-child(2) {
  left: 20%;
  top: 80%;
  animation-delay: 0.5s;
}
.particle:nth-child(3) {
  left: 30%;
  top: 40%;
  animation-delay: 1s;
}
.particle:nth-child(4) {
  left: 40%;
  top: 70%;
  animation-delay: 1.5s;
}
.particle:nth-child(5) {
  left: 50%;
  top: 30%;
  animation-delay: 2s;
}
.particle:nth-child(6) {
  left: 60%;
  top: 60%;
  animation-delay: 2.5s;
}
.particle:nth-child(7) {
  left: 70%;
  top: 25%;
  animation-delay: 3s;
}
.particle:nth-child(8) {
  left: 80%;
  top: 75%;
  animation-delay: 3.5s;
}
.particle:nth-child(9) {
  left: 90%;
  top: 50%;
  animation-delay: 4s;
}
.particle:nth-child(10) {
  left: 15%;
  top: 60%;
  animation-delay: 4.5s;
}

.content {
  position: relative;
  z-index: 2;
  text-align: center;
  padding: 2rem;
  max-width: 80%;
}

.icon {
  font-size: 4rem;
  margin-bottom: 1.5rem;
  animation: swing 2s infinite ease-in-out;
}

.main-title {
  font-size: 3.5rem;
  font-weight: 800;
  color: white;
  margin-bottom: 1rem;
  text-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
  letter-spacing: 0.05em;
}

.subtitle {
  font-size: 1.5rem;
  color: rgba(255, 255, 255, 0.95);
  line-height: 1.6;
  text-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
  font-weight: 500;
}

@keyframes float-particle {
  0%,
  100% {
    transform: translateY(0) scale(1);
    opacity: 0.6;
  }
  50% {
    transform: translateY(-30px) scale(1.2);
    opacity: 1;
  }
}

@keyframes swing {
  0%,
  100% {
    transform: rotate(-5deg);
  }
  50% {
    transform: rotate(5deg);
  }
}

@media (max-width: 768px) {
  .main-title {
    font-size: 2.5rem;
  }

  .subtitle {
    font-size: 1.2rem;
  }

  .icon {
    font-size: 3rem;
  }

  .particle {
    display: none;
  }
}
</style>

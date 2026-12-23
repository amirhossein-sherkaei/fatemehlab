'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import {
  ArrowLeft,
  ChevronDown,
  Sparkles,
} from 'lucide-react';

import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

type MotionProduct = {
  id: string;
  name: string;
  brand: string | null;
  image: string;
};

type Props = {
  products: MotionProduct[];
};

const stories = [
  {
    number: '01',
    eyebrow: 'THE BEAUTY RITUAL',
    title: 'زیبایی، از انتخابی آگاهانه آغاز می‌شود.',
    description:
      'از مراقبت پوست و مو تا محصولات آرایشی، انتخاب‌هایی را کشف کنید که با نیاز و سبک زندگی شما هماهنگ‌اند.',
  },
  {
    number: '02',
    eyebrow: 'DETAILS THAT MATTER',
    title: 'جزئیات را ببینید؛ با اطمینان انتخاب کنید.',
    description:
      'تصاویر، ویژگی‌ها و مشخصات هر محصول را بررسی کنید تا پیش از خرید، شناخت روشن‌تری از انتخابتان داشته باشید.',
  },
  {
    number: '03',
    eyebrow: 'MADE FOR YOUR ROUTINE',
    title: 'روتین زیبایی شما، با انتخابی درست شکل می‌گیرد.',
    description:
      'محصولات مورد علاقه‌تان را مرور کنید، گزینه‌ها را مقایسه کنید و با آرامش، انتخابتان را کامل کنید.',
  },
];

gsap.registerPlugin(ScrollTrigger);

export default function FblMotionExperience({ products }: Props) {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = sectionRef.current;
    if (!root) return;

    const motion = gsap.matchMedia();

    motion.add(
      '(prefers-reduced-motion: no-preference) and (min-height: 701px)',
      () => {
        const track = root.querySelector<HTMLElement>(
          '[data-motion-track]',
        );

        const scenes = gsap.utils.toArray<HTMLElement>(
          '[data-motion-scene]',
          root,
        );

        const productSlides = gsap.utils.toArray<HTMLElement>(
          '[data-motion-product]',
          root,
        );

        const progress = root.querySelector<HTMLElement>(
          '[data-motion-progress]',
        );

        const orbit = root.querySelector<HTMLElement>(
          '[data-motion-orbit]',
        );

        const glow = root.querySelector<HTMLElement>(
          '[data-motion-glow]',
        );

        const light = root.querySelector<HTMLElement>(
          '[data-motion-light]',
        );

        if (!track || scenes.length < 2) return;

        gsap.set(scenes, {
          autoAlpha: 0,
          y: 48,
        });

        gsap.set(scenes[0], {
          autoAlpha: 1,
          y: 0,
        });

        if (productSlides.length > 0) {
          gsap.set(productSlides, {
            autoAlpha: 0,
            x: 65,
            y: 38,
            scale: 0.82,
            rotation: -7,
          });

          gsap.set(productSlides[0], {
            autoAlpha: 1,
            x: 0,
            y: 0,
            scale: 1,
            rotation: -3,
          });
        }

        const transitionStep = 1.12;
        const totalDuration =
          (scenes.length - 1) * transitionStep + 1;

        const timeline = gsap.timeline({
          scrollTrigger: {
            trigger: track,
            start: () =>
              window.matchMedia('(max-width: 767px)').matches
                ? 'top top+=64px'
                : 'top top+=74px',
            end: 'bottom bottom',
            scrub: 0.72,
            invalidateOnRefresh: true,
          },
        });

        for (let index = 0; index < scenes.length - 1; index += 1) {
          const at = index * transitionStep;

          timeline
            .to(
              scenes[index],
              {
                autoAlpha: 0,
                y: -42,
                duration: 0.92,
                ease: 'power2.inOut',
              },
              at,
            )
            .fromTo(
              scenes[index + 1],
              {
                autoAlpha: 0,
                y: 58,
              },
              {
                autoAlpha: 1,
                y: 0,
                duration: 0.92,
                ease: 'power2.out',
              },
              at + 0.08,
            );

          if (productSlides.length > 1) {
            const outgoing = productSlides[index % productSlides.length];
            const incoming =
              productSlides[(index + 1) % productSlides.length];

            if (outgoing !== incoming) {
              timeline
                .to(
                  outgoing,
                  {
                    autoAlpha: 0,
                    x: -70,
                    y: -25,
                    scale: 0.84,
                    rotation: 7,
                    duration: 0.95,
                    ease: 'power2.inOut',
                  },
                  at,
                )
                .fromTo(
                  incoming,
                  {
                    autoAlpha: 0,
                    x: 85,
                    y: 55,
                    scale: 0.78,
                    rotation: -8,
                  },
                  {
                    autoAlpha: 1,
                    x: 0,
                    y: 0,
                    scale: 1,
                    rotation: index % 2 === 0 ? 3 : -3,
                    duration: 1,
                    ease: 'power2.out',
                  },
                  at + 0.08,
                );
            }
          }
        }

        if (progress) {
          timeline.to(
            progress,
            {
              scaleX: 1,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        if (orbit) {
          timeline.to(
            orbit,
            {
              rotation: 105,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        if (glow) {
          timeline.to(
            glow,
            {
              scale: 1.16,
              xPercent: 5,
              yPercent: -7,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        if (light) {
          timeline.to(
            light,
            {
              xPercent: -9,
              yPercent: 13,
              duration: totalDuration,
              ease: 'none',
            },
            0,
          );
        }

        const refreshFrame = window.requestAnimationFrame(() => {
          ScrollTrigger.refresh();
        });

        return () => {
          window.cancelAnimationFrame(refreshFrame);
          timeline.scrollTrigger?.kill();
          timeline.kill();
        };
      },
    );

    return () => motion.revert();
  }, []);

  // Keep seasonal Yalda packs out of the evergreen beauty showcase.
  // This changes only the visual selection, not the product catalog.
  const selectedProducts = products
    .filter((product) => !/(?:یلدا|yalda)/iu.test(product.name))
    .slice(0, 3);

  return (
    <section
      ref={sectionRef}
      className="fbl-motion-experience fbl-motion-experience--v3"
      aria-label="تجربه سینمایی فاطمه بیوتی لند"
    >
      <div
        className="fbl-motion-v3__track"
        data-motion-track
      >
        <div className="fbl-motion-v3__canvas">
          <div
            className="fbl-motion-v3__backdrop-word"
            aria-hidden="true"
          >
            BEAUTY
          </div>

          <div
            className="fbl-motion-v3__ambient"
            data-motion-light
            aria-hidden="true"
          />

          <div className="fbl-motion-v3__topbar">
            <div className="fbl-motion-v3__brand-mark">
              FBL
            </div>

            <div className="fbl-motion-v3__brand-copy">
              <strong>فاطمه بیوتی لند</strong>
              <span>FATEMEH BEAUTY LAND</span>
            </div>

            <div className="fbl-motion-v3__topbar-center">
              THE BEAUTY EDITION
            </div>

            <div className="fbl-motion-v3__topbar-side">
              <span>01</span>
              <i />
              <span>03</span>
            </div>
          </div>

          {/* Full-bleed product stage */}
          <div
            className="fbl-motion-v3__stage"
            aria-label="ویترین محصولات منتخب"
          >
            <div
              className="fbl-motion-v3__stage-glow"
              data-motion-glow
            />

            <div
              className="fbl-motion-v3__stage-orbit"
              data-motion-orbit
            />

            <div className="fbl-motion-v3__stage-orbit-inner" />

            <div className="fbl-motion-v3__stage-floor" />

            <div className="fbl-motion-v3__product-deck">
              {selectedProducts.length > 0 ? (
                selectedProducts.map((product, index) => (
                  <figure
                    key={product.id}
                    className="fbl-motion-v3__product"
                    data-motion-product
                  >
                    <div className="fbl-motion-v3__product-image">
                      <Image
                        src={product.image}
                        alt=""
                        width={1200}
                        height={1200}
                        sizes="(max-width: 899px) 72vw, 48vw"
                        priority={index === 0}
                        draggable={false}
                      />
                    </div>

                    <figcaption className="fbl-motion-v3__product-caption">
                      <span>
                        BEAUTY SELECTION · 0{index + 1}
                      </span>

                      <strong>
                        {product.name}
                      </strong>

                      <small>
                        {product.brand || 'BEAUTY & CARE'}
                      </small>
                    </figcaption>
                  </figure>
                ))
              ) : (
                <div className="fbl-motion-v3__fallback">
                  <Sparkles size={42} strokeWidth={1} />
                  <strong>FBL</strong>
                  <span>BEAUTY & CARE</span>
                </div>
              )}
            </div>

            <div className="fbl-motion-v3__stage-side-label">
              <span>CURATED BEAUTY</span>
              <i />
              <span>EST. 2026</span>
            </div>

            <div className="fbl-motion-v3__stage-seal">
              <span>THE</span>
              <strong>BEAUTY</strong>
              <i>✦</i>
              <small>COLLECTION</small>
            </div>

            <span className="fbl-motion-v3__ornament fbl-motion-v3__ornament--one">
              ✦
            </span>
            <span className="fbl-motion-v3__ornament fbl-motion-v3__ornament--two">
              ✧
            </span>
            <span className="fbl-motion-v3__ornament fbl-motion-v3__ornament--three">
              ✦
            </span>
          </div>

          {/* Editorial copy */}
          <div className="fbl-motion-v3__copy">
            <div className="fbl-motion-v3__copy-heading">
              <span className="fbl-motion-v3__eyebrow">
                <i />
                BEAUTY, WITH INTENTION
              </span>

              <span className="fbl-motion-v3__edition">
                VOL. 01 — 2026
              </span>
            </div>

            <div className="fbl-motion-v3__scenes">
              {stories.map((story) => (
                <article
                  key={story.number}
                  className="fbl-motion-v3__scene"
                  data-motion-scene
                >
                  <span className="fbl-motion-v3__scene-number">
                    {story.number}
                    <i> / 03</i>
                  </span>

                  <span className="fbl-motion-v3__scene-eyebrow">
                    {story.eyebrow}
                  </span>

                  <h2>{story.title}</h2>

                  <p>{story.description}</p>
                </article>
              ))}
            </div>

            <div className="fbl-motion-v3__progress">
              <div className="fbl-motion-v3__progress-track">
                <span data-motion-progress />
              </div>

              <div className="fbl-motion-v3__progress-labels">
                <span>کشف</span>
                <span>بررسی</span>
                <span>انتخاب</span>
              </div>
            </div>

            <div className="fbl-motion-v3__footer">
              <Link
                href="/products"
                className="fbl-motion-v3__cta"
              >
                <span>مشاهده و انتخاب محصولات</span>

                <i>
                  <ArrowLeft size={18} aria-hidden="true" />
                </i>
              </Link>

              <span className="fbl-motion-v3__scroll-hint">
                برای ادامه، اسکرول کنید
                <ChevronDown size={16} aria-hidden="true" />
              </span>
            </div>
          </div>

          <div className="fbl-motion-v3__bottomline">
            <span>FATEMEH BEAUTY LAND</span>
            <span>BEAUTY · CARE · CONFIDENCE</span>
            <span>01 — 03</span>
          </div>

          <div
            className="fbl-motion-v3__edge-glow"
            aria-hidden="true"
          />
        </div>
      </div>
    </section>
  );
}
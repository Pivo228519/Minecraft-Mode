package com.example.weaponmod;

import net.minecraft.entity.EntityLivingBase;
import net.minecraft.entity.projectile.EntityThrowable;
import net.minecraft.util.DamageSource;
import net.minecraft.util.math.RayTraceResult;
import net.minecraft.world.World;

public class EntityBullet extends EntityThrowable
{
    private float damage;

    public EntityBullet(World world)
    {
        super(world);
    }

    public EntityBullet(World world, EntityLivingBase shooter, float damage)
    {
        super(world, shooter);
        this.damage = damage;
    }

    @Override
    protected void onImpact(RayTraceResult result)
    {
        if (result.entityHit != null)
        {
            result.entityHit.attackEntityFrom(DamageSource.causeThrownDamage(this, getThrower()), damage);
        }
        if (!world.isRemote)
        {
            setDead();
        }
    }

    @Override
    protected float getGravityVelocity()
    {
        return 0.03F; // bullet drop
    }
}
